# 设计：自动获取 YouTube 字幕

[← 返回索引](../README.md) · 对应条目：[内置 LLM 抽取](./llm-extraction.md)第 1 节"不在本期范围"里的"自动抓取 YouTube 字幕" · 依赖：[内置 LLM 抽取](./llm-extraction.md) · 状态：**草稿（2026-11-28），待确认**（待定事项见第 8 节）

## 1. 目标

把导入的第一步从"打开 YouTube → 展开字幕 → 全选复制 → 回来粘贴"压缩成：

```
Import 页填入 YouTube 链接 → 点"Get subtitles" → 原文框里出现带时间戳的字幕 → 点"Extract"
```

- 优先取人工上传的字幕，没有时取自动生成的字幕。
- 保留时间戳（`[2:15] 先把鸡蛋打散`），这样 LLM 可以填写 `videoTimestamp`，详情页的"▶ 2:15"跳转就能用上。
- 字幕只是填进原文框，用户可以查看、删减（例如片头片尾、广告段落），然后再抽取。

**不在本期范围**：抖音、B 站等其他平台；没有字幕的视频的语音识别（需要下载音频再转写，成本和复杂度都高很多）；批量抓取一个频道或播放列表。

## 2. 现状调研（2026-11）

| 方式 | 现状 | 结论 |
|---|---|---|
| 网页播放器里的 `timedtext` 字幕地址 | YouTube 2025 年起逐步要求 PO Token（来源证明令牌），2026 年 8 月前后大面积生效：不带令牌时返回 200 但内容为空。令牌和视频绑定，需要浏览器环境才能生成 | 不可用 |
| 官方 Data API v3 `captions.download` | 只能下载**自己有编辑权限**的视频的字幕，还需要 Google 账号授权 | 不可用 |
| InnerTube `player` 接口，以 ANDROID / TV 客户端身份请求 | 目前拿到的字幕地址不需要令牌，可以直接下载。但这是 YouTube 随时会改的非公开接口，改动后需要自己跟进 | 可用，但维护成本在我们这边 |
| **yt-dlp**（外部命令行工具） | 维护非常活跃（2026-11-23 还有新版本），默认会自动选择不需要令牌的客户端；Windows 上是单个 exe，不需要安装 Python；可以用 `yt-dlp -U` 自行更新；许可证为 Unlicense | **推荐**：YouTube 的变化由 yt-dlp 社区跟进，我们只需更新 exe |

另外两点：
- **IP 限制**：YouTube 会封锁云服务器的 IP；家用网络或普通代理在个人使用的频率下基本没有问题。guest 访问大约每小时 300 个视频，个人使用远远用不到。
- **代理**：在国内访问 YouTube 需要代理。设置页已有"Server proxy"，yt-dlp 用 `--proxy` 参数使用它。

来源：yt-dlp 的 [PO Token Guide](https://github.com/yt-dlp/yt-dlp/wiki/PO-Token-Guide) 和 [issue #13075](https://github.com/yt-dlp/yt-dlp/issues/13075)、youtube-transcript-api 的 [issue #592](https://github.com/jdepoix/youtube-transcript-api/issues/592)、[Data API 文档](https://developers.google.com/youtube/v3/docs/captions/download)。以上结论来自文档和 issue，**本机还没有实际测试过**。

## 3. 方案（默认采用 yt-dlp，见决策 Y1）

### 3.1 配置

管理员在设置页新增 **"Subtitles"** 卡片（与"LLM"卡片同一种形式，存在 `app_settings`）：

| 设置 | 说明 |
|---|---|
| yt-dlp 路径 | 例如 `C:\tools\yt-dlp.exe`。环境变量 `KL_YTDLP_PATH` 优先 |
| 通过服务器代理连接 | 复用已有的"Server proxy"，默认关闭 |
| 首选语言 | 默认 `zh-Hans, zh, en`，见决策 Y2 |

- **"Test"按钮**：运行 `yt-dlp --version`，显示版本号；路径不对时显示错误原因。
- **"Update"按钮**：运行 `yt-dlp -U`，显示更新结果（见决策 Y3）。
- 没有配置路径时，Import 页不显示"Get subtitles"，和现在完全一样。

### 3.2 后端

新增接口 `POST /api/import/subtitles`，请求体为 `{url}`。所有登录用户都可以使用，和 Extract 一样。处理过程：

1. 用已有的 `SourceThumbnailService.youTubeVideoId` 取出视频 ID，再拼成标准地址 `https://www.youtube.com/watch?v=<id>`。用户填的原始链接**不**传给命令行，这样就不可能注入额外参数。
2. 在临时目录中运行（参数列表方式启动，不经过 shell）：
   ```
   yt-dlp --skip-download --write-subs --write-auto-subs
          --sub-langs "<首选语言>,<视频原语言>" --sub-format json3
          --write-info-json --no-playlist [--proxy http://host:port]
          -o "<tmp>/%(id)s" https://www.youtube.com/watch?v=<id>
   ```
3. 按决策 Y2 选出一条字幕：人工字幕优先于自动字幕，按首选语言的顺序；都没有时取视频原语言的自动字幕。
4. 把 json3 转成纯文本，每行一个时间点，例如 `[2:15] 先把鸡蛋打散`：
   - 去掉自动字幕常见的重复滚动行；
   - 把很短的片段合并成大约一句话一行，减少 token。
5. 从 info.json 读出标题和频道名一起返回，前端可以用来补充来源名称。
6. 返回 `{text, language, auto, title, channel, lineCount}`。
7. 删除临时目录。

错误处理沿用内置 LLM 抽取的约定：

| 情况 | 返回 |
|---|---|
| 没有配置 yt-dlp | 404 |
| 链接不是 YouTube 视频 | 400 |
| 视频没有任何可用字幕 | 422，提示"这个视频没有字幕，只能手动粘贴" |
| yt-dlp 运行出错 | 502，附带 stderr 的最后几行，例如 "Sign in to confirm your age" 或 "Video unavailable" |
| 超过 60 秒没有结束 | 504，并结束进程 |

另外：
- 同一用户同时只允许一个抓取；离开页面时取消，并结束进程（与 Extract 的取消方式一致）。
- 结果超过原文上限（100,000 字符）时照样返回，前端会提示超长，用户删减后再抽取。

### 3.3 界面

Import 页的"① Paste the source"卡片：

```
Source link [ https://youtu.be/…            ]  [Get subtitles]
Source text [ [0:35] 冷冻鱼柳放水里解冻……                      ]
              Chinese (auto-generated) · 412 lines · 9,830 / 100,000 characters
```

- 链接是 YouTube 视频，并且配置了 yt-dlp 时，才显示"Get subtitles"。抓取过程中按钮显示"Getting subtitles… 5s"，可以取消。
- 原文框里已经有内容时，先确认是否替换。
- 抓到的是自动字幕时，提示"自动字幕可能有错别字，抽取后请检查配料名"。
- 是否抓完后自动开始抽取，见决策 Y4；默认不自动，让用户先看一眼。

## 4. 隐私与安全

- yt-dlp 只访问 YouTube，不经过其他第三方服务。
- 命令行参数只包含校验过的视频 ID、固定的选项和管理员配置的代理，不包含用户输入的原始文本。
- yt-dlp 是一个会联网自我更新的可执行文件。只有管理员能设置路径和触发更新。

## 5. 测试

- **后端单元测试**：json3 转文本，覆盖时间戳格式、自动字幕的重复滚动行、片段合并、空字幕；字幕选择顺序，覆盖人工和自动、首选语言、只有原语言等情况。测试数据用几个小的 json3 文件。
- **后端集成测试**：通过一个可替换的进程运行接口，用假的 yt-dlp 代替真实程序，覆盖：
  - 正常返回；
  - 没有字幕返回 422，出错返回 502，超时返回 504，未配置返回 404；
  - 非 YouTube 链接返回 400，并且不会启动进程；
  - 取消后进程被结束。
- **前端测试**：按钮在配置、未配置以及链接不是 YouTube 时的显示；原文框已有内容时的替换确认。
- **端到端**：本机需要能访问 YouTube（或配置代理），用真实的 yt-dlp 各抓一次有人工中文字幕、只有自动字幕、没有字幕的视频。如果本机无法访问 YouTube，这一步需要你来确认。

## 6. 验收标准

- [ ] 填入有中文字幕的 YouTube 链接，点"Get subtitles"，几秒内原文框里出现带时间戳的字幕；接着点 Extract，得到的步骤带有视频时间。
- [ ] 只有自动字幕的视频也能抓到，并且有"自动字幕"的提示。
- [ ] 没有字幕、需要登录或已下架的视频，有清楚的错误提示，并且仍然可以手动粘贴。
- [ ] 没有配置 yt-dlp 时，Import 页和现在完全一样。

## 7. 备选方案（不采用时的退路）

如果不想在服务器上放一个外部程序（决策 Y1 选 B），就在 Java 里直接实现：以 ANDROID 客户端身份请求 InnerTube `player` 接口，取 `captionTracks`，下载 json3。

- **优点**：不依赖外部程序，部署简单。
- **缺点**：YouTube 一改，就要我们自己跟进；返回空内容的情况要单独识别。可以参考 youtube-transcript-api 的实现。

## 8. 待确认事项

| # | 问题 | 建议的默认做法 |
|---|---|---|
| Y1 | 用 yt-dlp 外部程序，还是在 Java 里直接请求 InnerTube | **yt-dlp**。YouTube 的变化由 yt-dlp 跟进，我们只需更新 exe |
| Y2 | 选哪一条字幕 | **人工字幕优先于自动字幕；语言按 `zh-Hans, zh, en` 的顺序；都没有时取视频原语言的自动字幕**。不使用 YouTube 的机器翻译：LLM 读外语字幕的效果通常比机器翻译后再读更好，而且菜谱本来就保留原语言 |
| Y3 | yt-dlp 怎么安装和更新 | **管理员自己下载 exe 并填写路径，设置页提供"Update"按钮**（运行 `yt-dlp -U`）。不在应用里自动下载，避免应用自己从网上拉可执行文件 |
| Y4 | 抓完字幕后是否自动开始抽取 | **不自动**，填进原文框后由用户点 Extract。可以先删掉无关段落，也能节省 token |
| Y5 | 是否保留时间戳 | **保留**，格式为 `[m:ss]`，供 LLM 填写 `videoTimestamp` |
