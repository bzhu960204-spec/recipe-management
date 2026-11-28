# 设计：自动获取 YouTube 字幕

[← 返回索引](../README.md) · 对应条目：[内置 LLM 抽取](./llm-extraction.md)第 1 节"不在本期范围"里的"自动抓取 YouTube 字幕" · 依赖：[内置 LLM 抽取](./llm-extraction.md) · 状态：**已实施（2026-11-28）**（决策见第 8 节，实施记录见第 9 节）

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

- [ ] 填入有中文字幕的 YouTube 链接，点"Get subtitles"，几秒内原文框里出现带时间戳的字幕；接着点 Extract，得到的步骤带有视频时间。（获取字幕已用真实 yt-dlp 和 YouTube 验证，约 20–25 秒；接真实 LLM 抽取需要你确认，见第 9 节）
- [x] 只有自动字幕的视频也能抓到，并且有"自动字幕"的提示。
- [x] 没有字幕、需要登录或已下架的视频，有清楚的错误提示，并且仍然可以手动粘贴。
- [x] 没有配置 yt-dlp 时，Import 页和现在完全一样。

## 7. 备选方案（不采用时的退路）

如果不想在服务器上放一个外部程序（决策 Y1 选 B），就在 Java 里直接实现：以 ANDROID 客户端身份请求 InnerTube `player` 接口，取 `captionTracks`，下载 json3。

- **优点**：不依赖外部程序，部署简单。
- **缺点**：YouTube 一改，就要我们自己跟进；返回空内容的情况要单独识别。可以参考 youtube-transcript-api 的实现。

## 8. 决策记录

| # | 问题 | 结论（2026-11-28） |
|---|---|---|
| Y1 | 用 yt-dlp 外部程序，还是在 Java 里直接请求 InnerTube | **yt-dlp**（你确认）。YouTube 的变化由 yt-dlp 跟进，我们只需更新 exe |
| Y2 | 选哪一条字幕 | **人工字幕优先于自动字幕；语言按 `zh-Hans, zh, en` 的顺序；都没有时取视频原语言的自动字幕；不使用机器翻译**（你确认）。LLM 读外语字幕的效果通常比机器翻译后再读更好，而且菜谱本来就保留原语言 |
| Y3 | yt-dlp 怎么安装和更新 | **管理员自己下载 exe 并填写路径，设置页提供"Update yt-dlp"按钮**（运行 `yt-dlp -U`），采用建议的默认做法。不在应用里自动下载，避免应用自己从网上拉可执行文件 |
| Y4 | 抓完字幕后是否自动开始抽取 | **不自动**（采用默认做法），填进原文框后由用户点 Extract。可以先删掉无关段落，也能节省 token |
| Y5 | 是否保留时间戳 | **保留**（采用默认做法），格式为 `[m:ss]`，供 LLM 填写 `videoTimestamp` |

## 9. 实施记录（2026-11-28）

### 验证

- **后端**：`mvn test` 共 99 个用例全部通过（新增 13 个）。
  - `TrackChooserTest`（3 个）：
    - 首选语言的人工字幕优先，同一语言先匹配完全相同的代码，再匹配地区变体（`zh` 能匹配到 `zh-CN`）。
    - 没有人工字幕时，只取标为 `-orig` 的原语言自动字幕；没有 `-orig` 标记时，取和视频语言相同的那一条。
    - 机器翻译的轨道（例如英文视频的 `zh-Hans` 自动字幕）不会被选中。
    - 依次退到视频原语言的人工字幕、其他语言的人工字幕；都没有时返回空。
  - `Json3TranscriptTest`（2 个）：片段合并成句；中文之间不加空格，英文之间加空格；去掉重复片段和空的换行事件；在 20 秒停顿或 60 个字符处换行；把不间断空格当作普通空格；时间超过一小时显示为 `h:mm:ss`。
  - `ProcessRunnerTest`（3 个）：用当前 JDK 直接运行一个单文件 Java 程序代替 yt-dlp。
    - 能读到退出码，标准输出和错误输出都按 UTF-8 读取。
    - 超时返回 504；取消后立即结束并返回 409。
    - 程序不存在时返回 502。
  - `SubtitleServiceIntegrationTest`（5 个）：yt-dlp 用模拟对象代替，它在工作目录里写出真实 yt-dlp 会写的文件。
    - 两次运行的参数：第一次带代理、标准地址和 `--`；第二次用 `--load-info-json` 读取第一次的结果，并带 `--write-subs` 或 `--write-auto-subs`。
    - 返回的文本带标题和频道；临时目录用完后被删除。
    - 没有字幕返回 422，并且不会运行第二次；yt-dlp 报错返回 502，附带它给出的原因。
    - 不是 YouTube 链接（包括夹带命令的链接）返回 400，未配置返回 404，这两种情况都不会启动进程。
    - 首选语言的校验。
- **前端**：`npx vitest run` 共 117 个用例全部通过（新增 2 个，在 `ImportPage.test.tsx`）：
  - 只有在配置了 yt-dlp 并且链接是 YouTube 时才显示"Get subtitles"；抓到的字幕填进原文框，并显示语言、"automatic captions"和行数。
  - 原文框里已有内容时先确认，不确认就不发请求；没有配置时不显示按钮。

  `tsc -b`、`npm run lint`、`prettier --write src` 均无问题。
- **端到端**：用**真实的 yt-dlp 2026.11.23** 和真实的 YouTube 验证（本机可以直连 YouTube，没有用代理）。临时数据库，后端 18088，前端 15173。
  - **设置页**：填写 yt-dlp 路径后点 Test，显示 "yt-dlp 2026.11.23 is ready."；保存后 Import 页出现"Get subtitles"；"Update yt-dlp"显示 "yt-dlp is up to date"。
  - **Chef Wang 的西红柿炒蛋**（中文视频）：约 22 秒得到 30 行带时间戳的字幕，文本开头有中文标题和频道名。
    - 这个视频只上传了英文字幕，也没有中文自动字幕（实际查看 info.json：没有标注语言，人工字幕只有 `en`，自动字幕只有一条非 `-orig` 的轨道）。所以按 Y2 选中的是英文人工字幕，这是正确的结果。
  - **Kenji 的视频**：没有人工字幕，取到 `en-orig`（"English (Original)"，自动字幕），共 143 行，界面显示"自动字幕可能听错，请检查配料名"的提示。首选语言虽然排在最前面的是 `zh-Hans`，机器翻译的中文轨道也**没有**被选中。
  - **Chinese Cooking Demystified 的视频**：取到人工英文字幕，共 121 行。这里发现人工字幕里有 320 个不间断空格（U+00A0），导致文本里出现双空格，已修复（见下表）。
  - **错误情况**：不存在的视频返回 502 "This video is unavailable"；不是 YouTube 的链接返回 400。
  - **取消**：
    - 在界面上取消后按钮立即恢复，随后马上再抓一次可以正常完成。
    - 直接调用取消接口返回 204，正在进行的抓取 4 秒内以 409 "Cancelled." 结束。
    - 抓取进行中再发一个请求，返回 409 "Already getting subtitles…"。
    - 结束后没有残留的 yt-dlp 进程，也没有残留的临时目录。
  - 下载的 yt-dlp.exe、临时数据库和 jar 都已删除；验证期间没有动 5173/5174/8088 上的服务。
- **还需要你确认**：配置真实的 LLM 后，用一个中文视频完整走一遍"Get subtitles → Extract"，看看步骤里是否带上了视频时间（验收第 1 条后半）。如果在需要代理的网络里使用，还需要确认开启"Connect through the server proxy"后也能抓到。

### 与设计不同或需要补充的地方

| 条目 | 实际做法 |
|---|---|
| §3.2 两次运行 | 设计里只运行一次 yt-dlp，同时请求首选语言和自动字幕。实现时发现这样不行：请求自动字幕的 `zh-Hans` 时，yt-dlp 可能给出英文语音的**机器翻译**，违反 Y2。现在改为：第一次只写出 info.json，由 Java 按 Y2 选出一条轨道；第二次用 `--load-info-json` 只下载这一条，不需要再请求一次视频页面。原语言的自动字幕在 yt-dlp 里以 `-orig` 结尾，真实视频验证了这一点。 |
| §3.2 输出 | yt-dlp 的输出全部写到工作目录里的文件，而不是从管道读取：一是 Windows 控制台的代码页会把中文变成乱码，二是输出很多时不会卡住。启动时设置 `PYTHONUTF8=1`。<br>Windows 上的 yt-dlp.exe 会再启动一个子进程，所以超时和取消时连同子进程一起结束。<br>加了 `--ignore-config`，避免本机的 yt-dlp 配置文件影响结果。 |
| §3.2 接口 | `GET /api/import/subtitles` 返回是否可用；`POST /api/import/subtitles` 的请求体为 `{url, requestId}`；取消接口为 `POST /api/import/subtitles/{requestId}/cancel`。<br>管理员接口为 `/api/admin/settings/subtitles`（读取和保存），以及 `/test`（运行 `--version`）和 `/update`（运行 `-U`）。<br>超时：列出字幕 90 秒，下载字幕 60 秒，Update 180 秒。 |
| §3.2 转文本 | 片段先合并成句：遇到句末标点、超过 60 个字符或距这一行开始超过 20 秒时换行。<br>文本开头加上 "Video title:" 和 "Channel:"，因为字幕里很少说菜名和频道名，这样 LLM 可以填写标题和来源。 |
| §3.3 界面 | "Get subtitles"放在 Extract 卡片（"① Paste the source"）里，所以要**同时配置了 LLM** 才会出现。只配置了 yt-dlp、用"复制提示词"流程时不提供；需要的话以后再加。<br>原文框下方显示语言名、是否为自动字幕和行数。手动编辑原文后，这行信息会消失。 |
| §2 结论 | 在本机的实测和调研结论一致：yt-dlp 默认选择不需要 PO Token 的客户端，三个视频都能取到字幕，每次大约 20–25 秒，大部分时间花在第一次获取视频信息上。 |
