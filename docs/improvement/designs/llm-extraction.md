# 设计：内置 LLM 抽取

[← 返回索引](../README.md) · 对应条目：[U1.4](../02-usability.md#21-获取从视频到-json) · 依赖：[导入工作流](./import-workflow.md) · 状态：**已实施（2026-11-28），待用真实模型确认**（决策见第 8 节，实施记录见第 9 节）

## 1. 目标

把导入从"复制提示词 → 打开外部 LLM → 复制结果 → 回来粘贴"压缩成：

```
Import 页粘贴字幕（或其他原文）→ 点"Extract" → 直接进入现有的预览
```

预览之后的一切（查重、警告定位、逐条选择、保存）完全复用[导入工作流](./import-workflow.md)，本期不改。

**不在本期范围**：自动抓取 YouTube 字幕（需要处理语言、自动生成字幕和接口变化，单独评估）、图片识别（拍菜谱书）、流式显示生成过程。

## 2. 配置

管理员在设置页新增 **"LLM"** 卡片（与现有的"Server proxy"同一种形式，存在 `app_settings` 表）：

| 设置 | 说明 |
|---|---|
| Base URL | OpenAI 兼容接口的地址，例如 `https://api.openai.com/v1`、`https://api.deepseek.com/v1`、本机 Ollama 的 `http://localhost:11434/v1` |
| API Key | 输入后只显示后 4 位；留空表示不需要（本机模型） |
| Model | 例如 `gpt-4o-mini`、`deepseek-chat`、`qwen2.5:14b` |
| 超时 | 默认 120 秒 |

- 提供 **"测试连接"** 按钮：发一个很短的请求，显示成功或错误原因（复用 `SourceThumbnailService.testProxy` 的交互）。
- 环境变量 `KL_LLM_BASE_URL`、`KL_LLM_API_KEY`、`KL_LLM_MODEL` 优先于界面设置，方便部署时不把 Key 写进数据库。
- 没有配置时，Import 页不显示"Extract"，保持现在的复制提示词流程。

## 3. 后端

- 新增 `LlmClient`：用 Spring 的 `RestClient` 调用 `POST {baseUrl}/chat/completions`。请求只有两条消息：system 为所选模板的提示词（与"复制提示词"复制的内容完全相同），user 为用户粘贴的原文。设置 `temperature: 0`；如果服务支持，请求 `response_format: {type: "json_object"}`，不支持时自动去掉重试一次。
- 新增接口 `POST /api/import/extract`：`{templateId, text, sourceUrl?}` → 调用 LLM → 用与前端 `extractJson` 相同的规则从回复中取出 JSON（后端放一份同样的实现）→ 交给现有的 `ImportService.preview` 和查重 → 返回与 `/api/import/preview` **完全相同**的结构。`sourceUrl` 填写时写入结果的 `source.url`（模型经常拿不到链接）。
- 原文长度限制 100,000 字符（约 1 小时视频的字幕），超出时返回 400 并提示截断。
- 回复不是合法 JSON 时返回 422，附带模型原始回复的前 2,000 字符，前端显示出来并允许"把回复放进粘贴框手动修"。
- 每次调用记录用时和 token 用量（如果服务返回）到日志，不另建表。

## 4. 界面

Import 页的"① Get the prompt"卡片在配置了 LLM 时变为两种模式：

```
① Source   [ 粘贴字幕、网页文字或笔记…                         ]
            Source URL (可选) [ https://youtu.be/…              ]
            Template [Recipe extraction ▾]        [Extract ✨]   或  复制提示词，用外部 LLM
```

- 点"Extract"后按钮显示"Extracting… 23s"并可以取消（前端 `AbortController`，后端请求随之中断）。
- 成功后直接显示预览列表（与粘贴 JSON 后的效果一样），粘贴框里填入模型返回的 JSON，方便查看和手动修改。
- 失败时显示错误；模型回复无法解析时提供"放进粘贴框"按钮。
- "复制提示词，用外部 LLM"的旧流程保留为次要链接。

## 5. 隐私

原文会发送给配置的 LLM 服务。设置卡片上注明这一点；使用本机模型（Ollama）时数据不出本机。API Key 存在数据库时会进入整库备份（见决策 L2）。

## 6. 测试

- 后端：用 MockWebServer（或 `MockRestServiceServer`）模拟 OpenAI 兼容接口，覆盖：正常返回、回复带代码块和说明文字、`response_format` 不支持时的重试、非 JSON 回复返回 422、超时、未配置时 404、原文过长 400、`sourceUrl` 写入结果。
- 前端：配置与未配置两种模式的切换；取消请求。

## 7. 验收标准

- [ ] 配置 OpenAI 兼容服务后，粘贴一段字幕点"Extract"，不离开页面就能看到预览并保存。（用模拟的 OpenAI 兼容服务验证通过；接真实服务的确认见第 9 节）
- [ ] 本机 Ollama 也能用（Base URL 指向本机，Key 留空）。（本机没有 Ollama，未验证）
- [x] 模型回复不合法时有清楚的提示，并且能把回复拿出来手动修。
- [x] 未配置时，Import 页和现在完全一样。

## 8. 决策记录

| # | 问题 | 结论（2026-11-28，均采用默认做法） |
|---|---|---|
| L1 | 支持哪些服务 | **只支持 OpenAI 兼容的 Chat Completions 接口**。OpenAI、DeepSeek、通义千问（兼容模式）、Moonshot、Ollama、LM Studio 都提供这种接口，一种实现覆盖大多数情况 |
| L2 | API Key 存在哪里 | **数据库（`app_settings`），环境变量优先**。个人应用不做加密；界面只显示后 4 位。代价是 Key 会进入整库备份 |
| L3 | 输入范围 | **本期只支持粘贴文本**，`sourceUrl` 只作为来源记录，不去抓取。自动抓字幕以后单独评估 |
| L4 | 谁可以使用 | **所有登录用户都可以使用，只有管理员可以配置** |

## 9. 实施记录（2026-11-28）

### 验证

- **后端**：`mvn test` 共 78 个用例全部通过（新增 9 个）。`ImportExtractIntegrationTest`（6 个）用 JDK 自带的 `HttpServer` 在本机随机端口模拟 OpenAI 兼容接口（没有新增依赖），覆盖：
  - 请求内容：system 是模板提示词（与"复制提示词"的内容相同），user 是原文，`temperature: 0`，带 `response_format` 和 Bearer Key。
  - 回复带代码块和说明文字时能取出 JSON；`sourceUrl` 覆盖模型写的链接，并保留来源名称。
  - 不支持 `response_format` 时自动去掉它重试，之后的请求直接不带。
  - 回复不是 JSON、JSON 不完整、或者没有菜谱时，都返回 422，并附带模型原始回复。
  - 服务返回 401 时提示 Key 被拒绝；超时返回 504；取消后在 1 秒内结束并返回 409。
  - 未配置时返回 404；原文超长时返回 400，这两种情况都不会向模型服务发请求。
  - 设置只返回 Key 的后 4 位，Key 留空表示保留原来的；Base URL 必须是 http 或 https；"测试连接"可用。

  `JsonExtractorTest`（3 个）：代码块和说明文字、BOM、字符串里的括号、`<think>` 块、不完整的 JSON。
- **前端**：`npx vitest run` 共 107 个用例全部通过（新增 4 个）。`ImportPage.test.tsx`（组件测试）覆盖：
  - 未配置时只有"Copy prompt"。
  - 配置后可以抽取：粘贴框被填入 JSON、出现预览、请求带 `AbortSignal`；可以在两种方式之间切换。
  - 取消时，页面的请求被中断，服务端的取消接口也被调用。
  - 422 时可以"把回复放进粘贴框"。

  `tsc -b`、`npm run lint`、`prettier --write src` 均无问题。
- **端到端**（临时数据库，后端 18088，前端 15173）：本机没有 Ollama 或 LM Studio，也没有可用的 API Key，所以用一个 Node 写的 OpenAI 兼容替身服务（端口 18099）代替真实模型。替身服务按模型名决定行为：正常返回带代码块的中文菜谱、拒绝 `response_format`、只回一句话、60 秒才回答。验证结果：
  - **未配置**：Import 页和原来一样（只有"Copy prompt"）。
  - **设置页**：
    - 填错 Key 时，测试连接提示"rejected the API key (401): Incorrect API key provided"；填对后提示"Connected"。
    - 保存后，粘贴的 `…/v1/chat/completions` 规范为 `…/v1`，界面只显示 `…9876`。
  - **抽取**：
    - 粘贴中文字幕和 YouTube 链接后点 Extract，按钮显示"Extracting… Ns"，约 2 秒后出现预览，Toast 为"chef-ok found 1 recipe in 2s. Check it below."。
    - 粘贴框里是去掉代码块后的 JSON，来源链接已换成手填的；保存后进入详情页，中文没有乱码，视频嵌入正常。
    - 同一个链接再抽取一次，预览标出"1 possible duplicate"。
  - **不支持 JSON 模式的服务**：替身服务日志显示先带 `response_format`，被拒绝后不带再请求一次，抽取照常成功。
  - **回复里没有 JSON**：显示"The model's answer did not contain any JSON."，并显示模型原文；点"Put the answer in the paste box"后，原文进入粘贴框。
  - **取消**：
    - 在界面上取消，按钮立即恢复，取消接口返回 204。
    - 直接调用接口取消时，抽取请求在 1.5 秒内结束并返回 409，而不是等满 60 秒。
  - **原文过长**：返回 400，提示实际字数和上限。
  - **环境变量**：用 `KL_LLM_MODEL` 和 `KL_LLM_API_KEY` 重启后，界面标出这两项来自环境变量；在界面保存别的值不会覆盖它们，测试连接使用的是 `env-model`。
  - **布局**：360 宽度下 Import 页没有横向滚动。
- **还需要你确认**：用真实的 OpenAI 兼容服务（例如 DeepSeek）和本机 Ollama 各抽取一次，确认第 7 节前两条。

### 与设计不同或需要补充的地方

| 条目 | 实际做法 |
|---|---|
| §2 配置 | 存在 `app_settings` 的 `llm.base-url`、`llm.api-key`、`llm.model`、`llm.timeout-seconds`、`llm.use-proxy` 这几个键里，没有新的迁移。<br>环境变量通过 `application.yml` 的 `kitchen-ledger.llm.*` 读入，只要不为空就优先；界面上对应的输入框禁用。保存时也不会把这几项写进数据库，界面填了 Key 也不保存，避免 Key 多一份进入备份。<br>超时可设 5–600 秒。另外新增了"通过服务器代理连接"选项，复用设置页里已有的 Server proxy，默认关闭；设计里没有提到它，用于访问需要代理才能连上的服务。 |
| §2 Key | 接口不返回 Key 本身，只返回是否已设置和后 4 位。表单里 Key 留空表示保留；"Remove key"用来删除。 |
| §2 Base URL | 接受带或不带结尾 `/`、或者完整的 `…/chat/completions` 地址，统一存成 API 根地址。 |
| §3 后端 | `LlmClient` 用 JDK 的 `HttpClient`（与 `SourceThumbnailService` 一致），而不是 `RestClient`，这样可以用 `sendAsync` 的 future 实现取消。<br>某个服务和模型的组合拒绝过 `response_format`（400 或 422）后，后端会记住，之后的请求直接不带，省掉一次失败的请求；重启后会重新尝试。<br>后端实现 `JsonExtractor` 时，另外去掉推理模型的 `<think>…</think>` 块，避免里面的括号干扰 JSON 的识别。 |
| §3 接口 | `POST /api/import/extract` 返回 `/api/import/preview` 的全部字段，另外多了 `json`（填进粘贴框的 JSON）、`model` 和 `elapsedMs`。<br>新增 `GET /api/import/llm`（所有登录用户都能读，告诉前端是否显示 Extract）和 `POST /api/import/extract/{requestId}/cancel`。<br>错误状态码：未配置 404，原文过长或链接不是 http(s) 400，回复无法使用 422（附带 `reply`），模型服务报错或连不上 502，超时 504，取消 409。模型返回了 JSON 但里面没有菜谱时，也按 422 处理，这样同样可以把回复放进粘贴框。 |
| §3 sourceUrl | 填了链接时，覆盖模型写的 `source.url`（模型通常拿不到真实链接），但保留模型给的来源名称。 |
| §4 取消 | 前端每次抽取生成一个 `requestId`。取消时先中断浏览器的请求，再调用取消接口，后端随之中断对模型服务的请求。离开 Import 页时也会自动取消。`requestId` 没有用 `crypto.randomUUID`，因为手机通过局域网 http 访问时没有这个函数。 |
| §4 界面 | 配置后，第一步卡片变成"① Paste the source"：原文（显示字数和上限，超出时禁用 Extract）、来源链接、模板、Extract；右上角的"Use an external LLM"切换回原来的"复制提示词"卡片，那张卡片上也有"Extract here instead"可以切回。<br>第二步标题改为"② Check the JSON (or paste your own)"，原来的粘贴、上传功能不变。<br>"复制提示词"和"Extract"共用同一个模板选择（`useImportTemplate`）。 |
| §5 隐私 | 设置卡片上写明：原文会发送给配置的服务；用本机模型时数据不出本机；保存在界面里的 Key 会进入备份。 |
| 实现中顺带的改动 | `ApiError` 增加 `body` 字段（用来读取 422 返回的 `reply`），`api.post` 支持 `signal`。<br>端到端时发现：设置卡片的数据如果在管理员开始输入之后才加载完，会把已经输入的内容清掉。已改为一旦开始编辑就不再用加载的数据覆盖。 |
