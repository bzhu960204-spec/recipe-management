# 设计：详情页增强

[← 返回索引](../README.md) · 对应条目：[U4.2–U4.6](../02-usability.md#24-详情阅读)、[U8.3](../02-usability.md#28-编辑体验) · 状态：**已实施（2026-11-28）**，实施记录见第 8 节（决策见第 7 节）

U4.1（Method 区显示用量、时长、温度和分组）和 U5.1（配料勾选持久化）已经纳入 [Cook Mode 2.0](./cook-mode-v2.md)：详情页复用 `StepCard`，并与 Cook Mode 共用烹饪会话。本文不再重复。

## 1. 视频嵌入与按步骤跳转（U4.2）

### 1.1 嵌入

- 来源是 YouTube 时，在 Method 区上方显示一个视频区块。
- **点击后才加载**：先显示封面图（直接用 `i.ytimg.com` 的缩略图，或者已上传的封面）和一个播放按钮，点击后才创建 iframe（`https://www.youtube-nocookie.com/embed/<id>?enablejsapi=1`）。这样页面打开时不会去请求 YouTube，网络不通时也不会卡住页面。
- **加载失败的兜底**：iframe 8 秒内没有加载完成时，显示"无法加载视频（可能需要代理）· 在 YouTube 打开"。
- 其他来源（网页、书）保持现状，只显示外链。

### 1.2 按步骤跳转

- 步骤新增可选字段 `videoSeconds`（整数，表示这一步在视频中的开始时间）。
  - 数据库：新增迁移（版本号按实施顺序分配），为 `recipe_steps.video_seconds` 增加 INT 列，允许为空。
  - 导入：接受 `videoSeconds`（数字），或 `videoTimestamp`（`"2:15"`、`"1:02:03"` 形式的字符串），统一换算成秒。
  - 编辑器：步骤里新增一个"视频时间"输入框，格式为 `m:ss`。
  - 提示词：在内置的"Recipe extraction"模板中加入 `videoTimestamp`，说明"字幕里有时间戳时，记录这一步开始的时间"。同时修改"Reading a video transcript"一节：时间戳从步骤正文里去掉，但要记到 `videoTimestamp`。由于内置模板以 classpath 为准，需要像 V5、V8 那样加一个迁移，删除用户没有改过的内置模板，让系统重新生成。
- **界面**：有 `videoSeconds` 的步骤显示"▶ 2:15"的标签。
  - 详情页：点击后让嵌入的播放器跳到这个时间并开始播放（如果还没加载就先加载），用 iframe `postMessage` 发送 `seekTo` 和 `playVideo` 命令，不引入 YouTube 的 IFrame API 脚本。
  - Cook Mode：没有嵌入的播放器，点击后用新标签页打开 `https://youtu.be/<id>?t=135`。在手机上通常会直接打开 YouTube App。

## 2. 按手头的配料反推份量（U4.3）

- 在配料面板中，点击某个**可缩放并且有数量**的配料的用量，弹出一个小浮层："我有 [ 300 ] g 冷冻鱼柳"。
- 换算：`factor = 输入值 / quantityMin`，`servings = baseServings × factor`。份量从整数变为可以有一位小数，显示为"Serves 4.8"。`scaleFactor` 本来就支持小数。
- 面板顶部显示提示条："按 冷冻鱼柳 300 g 换算 · ×0.4 · [还原]"。
- 份量保存在烹饪会话里（与 Cook Mode 共用），刷新后不会丢失。
- 份量的 ±1 按钮在小数基础上加减 1；×½、×1、×2 按钮基于原始份量计算，不变。
- 输入的单位必须和配料本身的单位相同。如果开启了 §3 的公制显示，输入框的单位跟随显示单位，换算时先转回原始单位。

## 3. 单位换算（U4.4）

- 配料面板右上角新增切换："原单位 | 公制"。设置保存在 `kl.units`，所有菜谱通用，详情页、Cook Mode 和"复制"都遵循这个设置。
- 只换算**重量和体积**这两类有明确换算关系的单位，按阶段一建立的 `canonicalUnit` 判断：

| canonicalUnit | 换算为 |
|---|---|
| cup | 240 ml |
| tbsp / tsp | 15 ml / 5 ml |
| fl oz / pint / quart / gallon | 29.6 / 473 / 946 / 3785 ml |
| oz / lb | 28.35 / 453.6 g |
| 斤 / 两 | 500 / 50 g |
| g、kg、ml、l | 不变，但 ≥ 1000 g 显示为 kg，≥ 1000 ml 显示为 l |

- **不换算**：计数单位（个、片、瓣、clove 等）、"勺"（含义不明确），以及体积到重量（需要密度，不做）。
- **取整**：≥ 100 时取到 5 的倍数，10–100 之间取整数，< 10 时保留 1 位小数。勺类单位换成 ml 后同样适用这个规则。换算后的数值前面加 "≈"。
- 注意：中文菜谱里的"杯"按 240 ml 换算，实际常见的是 200–250 ml，所以同样标 "≈"。
- 实现：新增纯函数 `lib/units.ts → convert(amount, canonicalUnit, system)`，由 `formatAmount` 调用，并配套单元测试。

## 4. 笔记自动保存（U4.5）与编辑页离开提醒（U8.3）

- **详情页的"My notes"**：
  - 停止输入 800ms 后自动保存。
  - 输入框下方显示状态："保存中… / 已保存 / 保存失败，点击重试"。
  - 切换菜谱、组件卸载或关闭页面（`pagehide`）时，用 `fetch(..., { keepalive: true })` 把未保存的内容发出去。`keepalive` 可以带 Authorization 头，`sendBeacon` 不行。
- **编辑页**：自动保存还没完成时（有待保存的修改或正在保存），关闭或刷新页面会触发浏览器的 `beforeunload` 提醒；站内跳转则沿用现有的卸载时保存。

## 5. 标签页标题（U4.6）

新增 `useDocumentTitle(title)` hook，并在各页面使用：

| 页面 | 标题 |
|---|---|
| 菜谱列表 | `Recipes · Kitchen Ledger` |
| 详情 | `炸鱼柳 · Kitchen Ledger` |
| 编辑 | `Edit 炸鱼柳 · Kitchen Ledger` |
| Cook Mode | `3/8 炸鱼柳 · Kitchen Ledger`（计时器到时时由 Cook Mode 的标题闪烁接管） |
| 导入、模板、设置 | `Import · Kitchen Ledger` 等 |

## 6. 测试与验收

- 单元测试：`units.ts`（各单位换算、取整、不支持换算的单位原样返回）、时间戳解析（`2:15` 和 `1:02:03` 换算成秒）、反推份量的计算。
- 后端：导入时 `videoTimestamp` 的两种写法都能正确解析；新增的迁移。
- 验收：
  - [ ] 打开详情页不会请求 YouTube；点击后视频播放；网络不通时显示兜底提示。
  - [ ] 点击步骤上的"▶ 2:15"，视频跳到对应位置。
  - [ ] 输入"我有 300 g"后，所有可缩放的用量按比例变化，刷新后仍然保留。
  - [ ] 切换到公制后，cup 和 oz 显示为 ≈ ml 和 g，计数单位不变。
  - [ ] 输入笔记后直接关闭页面，再打开时内容还在。
  - [ ] 浏览器标签页标题显示菜名。

## 7. 决策记录

| # | 问题 | 结论（2026-11-28，均采用默认做法） |
|---|---|---|
| D1 | 是否在数据模型和提示词中加入步骤的视频时间（`videoSeconds`） | 加入（需要一个迁移，并刷新内置模板） |
| D2 | 单位换算提供哪些模式 | 只提供"原单位 / 公制"两种，不做"转成美制" |
| D3 | 中文"杯"的换算基准 | 240 ml，并标注 ≈ |

## 8. 实施记录（2026-11-28）

**代码位置**：
- 后端：`V11__step_video_seconds.sql`（新增列，并刷新未改过的内置模板）、`V12__backfill_canonical_units.java`（见下表）、`RecipeStep.videoSeconds`、`ImportService.readVideoSeconds`；内置模板 `recipe-extraction`（schema、example、prompt.md）和 `recipe-method`（schema）加入 `videoTimestamp`。
- 前端：`lib/units.ts`（换算）、`lib/youtube.ts`（时间戳解析、嵌入和跳转链接）、`lib/useDocumentTitle.ts`、`stores/units.ts`（`kl.units`）、`features/recipes/VideoEmbed.tsx`、`features/recipes/useNotesAutoSave.ts`；`IngredientPanel`、`StepCard`、`RecipeDetail`、`CookModePage`、编辑器的 Method 页签和 `useAutoSave` 相应修改。`cookSession` 新增 `scaledBy`（仍是 version 1，旧会话可以直接读取）。`useSaveNotes` 已删除，由 `useNotesAutoSave` 替代。

**验证**：
- 后端 `mvn test` 41 个用例通过。新增的用例覆盖：`videoSeconds` 和两种 `videoTimestamp` 写法的导入，无法识别时给出警告；`videoSeconds` 的保存和读取；V12 回填；内置示例里带有视频时间。
- 前端 `npm test` 64 个用例通过（新增 `units.test.ts`，并扩充 `cookSession`、`recipeDraft`、`sectionImport` 的用例）；`npm run lint`、`npx tsc -b`、`npm run format:check` 均无问题。
- 端到端：通过 `AUTO_SERVER` 只读导出真实数据库，在副本上运行生产包（端口 8099），原数据库没有改动。依次验证：
  - V11、V12 迁移执行成功；内置的"Recipe extraction"模板被重新生成，已包含 `videoTimestamp`。
  - 公制显示：½ 杯 → ≈120 ml，¼ 小勺 → ≈1.3 ml，2 大勺 → ≈30 ml；g 和计数单位不变；Cook Mode 和复制遵循同一设置。
  - 输入"我有 300 g 冷冻鱼柳"（原为 500 g）后显示"×0.6"，所有可缩放的用量按比例变化；刷新后仍然保留；点 +1 后提示条消失。点击用量不会勾选这一项配料。Cook Mode 抽屉里以 ml 输入"45 ml 白醋"得到 ×1.5、6 人份，并与详情页同步。
  - 在编辑器里为 4 个步骤填写视频时间，保存后由接口返回；输入"9:99"时显示格式提示。
  - 打开详情页时，视频区块不发出任何请求；点"▶ 1:48"后才创建 iframe（带 `start=108`）。第一次测试时 YouTube 不通，8 秒后显示兜底提示；第二次网络可达，播放器正常加载，再点"▶ 1:48"，播放器的 `getCurrentTime()` 由 0 变为 108，说明 postMessage 跳转生效。测试用的内置浏览器缺少视频解码器，所以没能真正播放。
  - Cook Mode 中点"▶ 5:20"打开 `https://youtu.be/0xoDzScAHs0?t=320`，当前步骤不变。
  - 笔记：输入后 800ms 显示"Saved"；在另一个标签页输入后**立即关闭**，内容（"少放点盐，油温190"）照样保存到了服务器。
  - 编辑页：修改后不失焦直接刷新，`beforeunload` 处理函数会拦截（合成事件的 `defaultPrevented` 为 true），并立即开始保存，刷新后修改仍在。
  - 标签页标题：`Recipes`、`炸鱼柳`、`Edit 炸鱼柳`、`New recipe`、`1/8 炸鱼柳`、`Import`、`Templates`、`Settings` 后面都带 `· Kitchen Ledger`。

**与设计不同的地方**：

| 设计 | 实际做法 | 原因 |
|---|---|---|
| §1.1 封面用 `i.ytimg.com` 缩略图或已上传的封面 | 只用**已上传**的封面；没有时显示深色占位和播放按钮 | 验收要求"打开详情页不请求 YouTube"，缩略图本身就是对 YouTube 的请求。注意：页面顶部的大图如果是导入时带来的 `img.youtube.com` 地址，仍会照常加载，这是原有的封面行为，与视频区块无关 |
| §1.1 视频区块放在"Method 区上方" | 放在配料和步骤两栏的**上方**，占满整行；点步骤上的时间标签时，先把播放器滚动到视野内再跳转 | 宽屏时 Method 栏较窄，放在整行宽度上更好看；步骤很长时，点击后能看到播放器 |
| §1.1 "8 秒内没有加载完成" | 用"播放器是否回应 postMessage"判断是否加载成功（页面持续发送 `listening`，直到播放器回应）；兜底链接带上最后一次请求的时间 | iframe 的 `load` 事件在网络出错时也会触发，无法用来判断 |
| §1.2 导入接受 `videoSeconds` 或 `"2:15"` / `"1:02:03"` | 额外接受纯秒数字符串 `"135"`；无法识别时整体导入给出警告，编辑器里的 Method JSON 导入则直接报错 | 与 YouTube 的 `t=135` 写法一致；两种导入原本就分别采用"警告"和"报错"的处理方式 |
| §1.2 修改"Recipe extraction"提示词 | 同时修改 `schema.json` 中的字段说明和 `prompt.md`，`recipe-method` 模板也加入了 `videoTimestamp` | `prompt.md` 并不会被程序读取，用户复制给 LLM 的是模板里的 schema 和示例，所以说明要写在 schema 里 |
| §2 "弹出一个小浮层" | 在这一行下面**展开一个行内小表单**（"I have [ ] g 冷冻鱼柳 [Scale]"），Esc 关闭 | 在 Cook Mode 的底部抽屉里，浮层容易被遮挡或超出屏幕；行内表单在触屏上更稳定 |
| §2 份量"可以有一位小数" | 会话里保存**未取整**的份量，只在显示时保留一位小数；"−"按钮在份量减 1 后会小于 1 时禁用 | 如果保存取整后的份量，作为基准的配料会显示成 319 g 而不是输入的 310 g |
| §2 提示条 | 提示条的内容（哪一个配料、输入的数量和单位）保存在会话的 `scaledBy` 中；±1、×½/×1/×2 会清除它，"Reset"恢复到原始份量 | 刷新后提示条和份量一起保留；手动改了份量，"按某配料换算"就不再成立 |
| §3 g、kg、ml、l"不变" | 这些单位不加 ≈，也不取整，仍按原来的分数格式显示，只是 ≥1000 时转为 kg 或 l。只有当菜谱里有需要换算的单位时，才显示"Original / Metric"切换 | 原本就是公制的数值是精确的；对全是克的菜谱，这个切换没有意义 |
| §3（设计未提） | 新增 **V12 迁移**，为 `canonical_unit` 为空但单位能识别的配料回填标准单位 | 端到端验证时发现，真实数据里的"杯、大勺、小勺"是在阶段一 U2.3 之前保存的，`canonical_unit` 为空，不回填的话换算不起作用（标准单位只在保存时计算） |
| §4 关闭页面时用 `pagehide` 发送 | 每次保存都使用 `keepalive`（请求体超过约 60KB 时退回普通请求）；除 `pagehide` 外，标签页进入后台（`visibilitychange` 变为 hidden）时也会立即保存；保存前先更新本地缓存 | 手机上切到别的 App 后页面可能直接被回收，不一定触发 `pagehide`；先更新缓存，切换菜谱后再回来时显示的是新内容 |
| §4 编辑页离开提醒 | 提醒的同时立即开始保存 | 如果用户选择留下，修改已经在保存了；如果用户坚持离开，请求也很可能已经发出 |
| §5 Cook Mode 标题 | 保留 Cook Mode 原有的标题逻辑（已经是 `3/8 炸鱼柳 · Kitchen Ledger`，到时会闪烁），没有改用新的 hook；登录页为 `Sign in`，新建页为 `New recipe` | 已经满足设计，没必要再改 |
| 界面文案 | 设计中的中文文案在界面上用英文（如 "I have"、"Saving… / Saved / Couldn't save · click to retry"） | 与应用现有界面的语言保持一致 |

**还需要你确认**：
- 在网络正常、有视频解码能力的浏览器里，点击步骤上的时间标签后，视频能从对应位置开始播放（跳转命令已经在播放器 API 层面验证过）。
- 真实浏览器在编辑页刷新时会弹出"离开此网站？"的提示（自动化浏览器不会显示这个原生弹窗）。
- 开发服务需要**重启**才会执行 V11、V12 迁移，并加载新的后端代码。
