# 设计：导入工作流提速

[← 返回索引](../README.md) · 对应条目：[U1.1、U1.2、U1.3](../02-usability.md#21-获取从视频到-json)、[U2.2、U2.4、U2.5、U2.6](../02-usability.md#22-导入与修正) · 状态：**已实施（2026-11-28）**（决策见第 8 节，实施记录见第 9 节）

## 1. 目标

把"看到一个视频 → 菜谱进库"压缩成**一个页面、最少的手动操作**：

```
现在：Templates 页复制提示词 → 外部 LLM → 复制 JSON → Import 页粘贴 → 点 Preview → 逐条点 Fix 找问题 → Save
目标：Import 页点"复制提示词" → 外部 LLM → 回到 Import 页粘贴（自动预览）→ 看警告并一键定位 → 处理重复 → 保存选中的
```

**不在本期范围**：内置 LLM 调用（U1.4，阶段三）、书签小工具和分享菜单（U1.5）、按新模板重新抽取（U1.6）。

## 2. 现状

| 环节 | 现在的实现 |
|---|---|
| 提示词 | 在 Templates 页查看和复制；Import 页只有一个指向 Templates 页的链接 |
| 粘贴 | Import 页的 `Textarea`，需要手动点 Preview；前端先 `JSON.parse`，失败就报错 |
| 预览 | `POST /api/import/preview` 返回 `{ index, recipe, warnings: string[] }`；界面只显示标题、配料数和步骤数 |
| 修正 | 点"Fix"后在卡片里打开完整的 `RecipeForm`，警告与具体字段之间没有关联 |
| 重复 | 不检测 |
| 保存 | `POST /api/import/commit` 一次保存全部菜谱（阶段一已改为原子操作） |
| 拖拽导入 | 在列表页拖入 `.json` 文件 → `ImportConfirmDialog` 只显示数量和警告 |

## 3. 功能设计

### 3.1 一键复制提示词（U1.1）

Import 页顶部新增"① 准备提示词"卡片：

- 模板下拉框：列出未归档的模板，默认选中"Recipe extraction"，记住上次的选择（`kl.import.templateId`）。
- **"复制提示词"**按钮：复制该模板当前版本的 `schema` 全文（提示词末尾已经有 `## Source` 段落，用户只需在后面粘贴字幕）。复制成功后显示 Toast"已复制，粘贴到 LLM 并附上字幕"。
- "查看"链接：跳转到 Templates 页的对应模板。

数据来源：复用现有的 `GET /api/templates` 和 `GET /api/templates/{id}`，**不需要改后端**。

### 3.2 粘贴即预览，自动清理（U1.2）

新增纯函数 `lib/jsonClean.ts → extractJson(text): { json: string; cleaned: boolean } | null`：

1. 去掉 ```` ```json ```` 和 ```` ``` ```` 代码块标记。
2. 去掉 JSON 前后的说明文字：找到第一个 `{` 或 `[`，再按括号配对找到与之匹配的闭合位置，跳过字符串内的括号。
3. 去掉 BOM 和全角空格。
4. 不修改 JSON 内部内容，不做"修复尾逗号"之类的猜测。

触发时机：

- 在文本框内**粘贴**（`onPaste`）后，先清理，再自动预览。
- 新增"从剪贴板粘贴"按钮（`navigator.clipboard.readText()`），方便手机使用，行为同上。
- 手动输入时**不会**自动预览，仍然点 Preview。
- 如果做过清理，提示"已去掉 JSON 前后的说明文字"。

### 3.3 重复检测（U1.3）

**后端**：预览结果的每一项增加 `duplicates` 字段：

```jsonc
{ "index": 0, "recipe": {...}, "warnings": [...],
  "duplicates": [ { "recipeId": 12, "title": "炸鱼柳", "matchedBy": "SOURCE" } ] }
```

匹配规则（同一用户内）：

| matchedBy | 规则 |
|---|---|
| `SOURCE` | 来源链接相同。YouTube 链接按视频 id 比较，复用 `SourceThumbnailService.youTubeVideoId`，所以 `youtu.be/x` 和 `youtube.com/watch?v=x` 视为相同；其他链接去掉协议、`www.`、末尾的 `/` 和查询参数后比较 |
| `TITLE` | 标题去掉首尾空格并忽略大小写后完全相同 |

实现方式：读出该用户所有菜谱的 `(id, title, sourceUrl)`，在内存中比较。这是个人量级（几千道以内），不需要建索引。

**保存接口改为逐条指定动作**：

```jsonc
POST /api/import/commit
{ "items": [
    { "recipe": {...}, "action": "CREATE" },
    { "recipe": {...}, "action": "REPLACE", "targetId": 12 },
    { "recipe": {...}, "action": "SKIP" }
] }
```

- `REPLACE`：用导入内容覆盖目标菜谱，但**保留**个人数据：`personalNotes`、`favorite`、上传的封面 `imageKey`，以及以后的做菜记录。走 `RecipeService.update` 的差量更新，配料和步骤的 id 尽量保持不变。
- 整批仍然在同一个事务里，失败时全部回滚。
- 旧格式 `{ "recipes": [...] }` 不再保留，因为只有本应用的前端在调用。

**界面**：有重复的条目显示"⚠ 可能已存在：炸鱼柳（来源相同）"，并提供三个选项：**跳过（默认）/ 覆盖 / 另存为新**。

### 3.4 警告直接定位（U2.2）

**后端**：警告从字符串改为结构化对象：

```jsonc
{ "message": "Could not read quantity '适量'", "path": "ingredients[2].quantity" }
```

- `path` 指向**解析后结果**里的位置，不是原始 JSON 里的位置，因为被跳过的条目会让下标错位。导入器为每条结果记录它的输出下标。
- 无法定位的警告（例如"条目被跳过"、"有未识别的字段"）的 `path` 为 `null`。

**前端**：

- 可以定位的警告显示为链接。点击后打开这一条的编辑器（`RecipeForm`），自动切换到对应的 tab（`ingredients`、`steps` 或 `basics`），滚动到对应的行，并高亮 2 秒。
- `RecipeForm` 新增一个可选属性 `focus?: { tab: EditorTab; row?: number; field?: string }`，表单里的字段加上 `data-path` 属性供定位使用。
- 在编辑器里点"Apply changes"后，这一条的警告清空（保持现有行为）。

### 3.5 完整预览与逐条选择（U2.4、U2.5）

每一条默认是折叠状态：

```
☑ 炸鱼柳   13 种配料 · 8 步 · 31 分钟 · 鱼     ⚠ 1   ⚠ 可能已存在 [跳过 ▾]   [展开] [修改]
```

- **展开**后显示只读预览：复用 Cook Mode 设计中的 `StepCard`（readOnly 模式）和 `IngredientPanel`，看起来和详情页一致。
- **复选框**：默认全部勾选；动作为"跳过"的条目自动取消勾选。底部按钮显示为"保存选中的 3 道"。
- 列表上方显示汇总："5 道 · 2 条警告 · 1 道可能重复"，并提供"全选 / 全不选"。

### 3.6 保存后的反馈（U2.6）

- Toast："已导入 3 道，跳过 1 道，覆盖 1 道"。
- 只有 1 道菜时，跳转到它的详情页（保持现有行为）。
- 多道菜时，跳转到 `/recipes?new=12,13,14`，列表中这些菜谱显示"新"标记。离开列表或清除筛选后，`new` 参数随之失效。

### 3.7 拖拽导入对话框

列表页拖入文件后弹出的 `ImportConfirmDialog` 保持简洁：

- 增加显示重复提示，并采用默认动作（重复的跳过）。
- 新增"在导入页中查看"按钮：通过路由 state 把预览结果带到 Import 页，在那里做细致处理（逐条选择、修改、更改动作）。

## 4. 接口变更汇总

| 接口 | 变更 |
|---|---|
| `POST /api/import/preview`、`/preview/file` | `items[].warnings` 改为 `{message, path}[]`；新增 `items[].duplicates` |
| `POST /api/import/commit` | 请求体改为 `{ items: [{ recipe, action, targetId? }] }`；响应改为 `{ created: [...], replaced: [...], skipped: n }` |

## 5. 文件

```
backend/.../service/ImportService.java          结构化警告（记录输出下标）、重复检测
backend/.../service/RecipeService.java           commit 按逐条动作处理（CREATE/REPLACE/SKIP），REPLACE 保留个人字段
backend/.../web/dto/ImportPreviewResponse.java   Warning、Duplicate 记录
backend/.../web/dto/ImportCommitRequest.java     items + action
frontend/src/lib/jsonClean.ts (+ .test.ts)       提取 JSON
frontend/src/features/import/ImportPage.tsx      拆分为 PromptCard、PasteCard、PreviewList、PreviewItem
frontend/src/features/recipes/RecipeForm.tsx     focus 属性和 data-path
frontend/src/features/recipes/ImportConfirmDialog.tsx
```

## 6. 测试

- 后端：重复检测（YouTube 的各种链接形式、标题大小写差异）、`REPLACE` 保留个人字段、警告 path 在有条目被跳过时仍然正确、`SKIP` 不写入数据。
- 前端：`extractJson`（代码块、前后说明文字、字符串中的括号、嵌套）、警告点击后定位到正确的 tab 和行（组件测试）。

## 7. 验收标准

- [x] 在 Import 页不跳转页面就能复制提示词。
- [x] 把 LLM 带代码块和说明文字的原样输出粘贴进来，自动出现预览。
- [x] 重新导入同一个视频的菜谱，会提示可能重复，默认跳过；选择覆盖后，个人笔记、收藏和封面都保留。
- [x] 点击警告能直接跳到对应的字段。
- [x] 可以只导入其中一部分；导入后能看到 Toast 和"新"标记。

## 8. 决策记录

| # | 问题 | 结论（2026-11-28，均采用默认做法） |
|---|---|---|
| I1 | 判断重复的依据：只看来源链接，还是来源链接或标题任意一个相同都算 | 两者任意一个相同都算，但标示匹配依据，最终由用户选择动作 |
| I2 | "覆盖"时保留哪些个人数据 | 保留个人笔记、收藏、上传的封面和做菜记录；tips、配料、步骤等其他内容全部用导入内容覆盖 |

## 9. 实施记录（2026-11-28）

### 验证

- **后端**：`mvn test` 共 46 个用例全部通过。新增 `ImportDuplicateFinderTest`（YouTube 各种链接形式、普通链接规范化、标题大小写、来源匹配排在前面）；`ImportServiceTest` 新增"有条目被跳过时 path 仍然正确"；`RecipeServiceIntegrationTest` 新增"REPLACE 保留笔记、收藏、封面，SKIP 不写入"，原来的原子性测试改用新接口。
- **前端**：`npm test` 共 79 个用例全部通过。新增 `jsonClean.test.ts`、`importPlan.test.ts`（路径到 tab 的映射、默认动作、提交内容、预览模型）和 `RecipeForm.test.tsx`（组件测试：定位到正确的 tab 和行，配料按分区重排后仍能找对）。`tsc -b`、`npm run lint`、`npm run format:check` 均无问题。
- **端到端**：用临时数据库启动后端和前端，验证了：粘贴带代码块和说明文字的 LLM 输出后自动预览；`youtu.be` 与 `watch?v=` 链接识别为同一来源；点击警告跳到 Ingredients tab 的对应输入框并高亮；展开只读预览；选择覆盖后保存，Toast 为"Imported 1, replaced 1"，跳转到 `/recipes?new=2,1` 并显示"New"标记；覆盖后个人笔记仍在；列表页拖入文件，对话框默认跳过重复项，"Review on import page"把预览带到 Import 页；缺少 `targetId` 的 REPLACE 返回 400。

### 与设计不同或需要补充的地方

| 条目 | 实际做法 |
|---|---|
| 3.3 重复检测的位置 | 放在单独的 `ImportDuplicateFinder`，不在 `ImportService` 里。这样 `ImportService` 仍然不访问数据库，原有单元测试不用改；控制器先调 `preview` 再调 `annotate`。用一个只取 `(id, title, sourceUrl)` 的 JPQL 投影读出该用户的所有菜谱。 |
| 3.3 多个匹配 | 来源匹配排在标题匹配之前。下拉框里每个匹配都有一个"Replace …"选项。勾选一条可能重复的菜谱（或点"全选"）时，默认动作是覆盖第一个匹配，而不是另存为新。 |
| 3.3 SKIP | SKIP 条目不需要带 `recipe`，前端也不发送，这样被跳过的条目即使数据不合法也不会让整批校验失败。`recipe` 为空的 CREATE/REPLACE、没有 `targetId` 的 REPLACE 都返回 400。提交接口的状态码从 201 改为 200，因为覆盖和跳过都不是"新建"。 |
| 3.4 `focus` 属性 | `RecipeForm` 的 `focus` 直接接收警告的 path 字符串，不用 `{ tab, row, field }`。tab 由 `lib/fieldPath.ts` 的 `tabForPath` 推出；定位时按"字段 → 行 → 列表"的顺序（`pathCandidates`）找最近的 `data-path`。配料行的下标是它在整道菜里的位置，不是在分区里的位置。 |
| 3.4 警告文字 | 文字里的"Ingredient N / Step N"仍是原始 JSON 里的序号，`path` 用的是解析后的下标，两者在有条目被跳过时可能不一致。 |
| 3.2 粘贴 | 只有当粘贴会替换整个文本框（文本框为空或全选）时才自动清理并预览；在已有内容中间粘贴仍是普通粘贴。手动点 Preview 也会做同样的清理。 |
| 3.5 只读预览 | 用 `lib/importPlan.ts` 的 `toPreviewRecipe` 把未保存的菜谱转成详情页的数据形状（按位置编 id，步骤关联先按 ref、再按名称解析，与后端一致），再交给 `IngredientPanel` 和 `StepCard`。预览里的 `canonicalUnit` 为空，所以不显示单位换算。 |
| 3.6 "新"标记 | 列表页任何筛选、搜索、排序的变化都会去掉 `new` 参数；从列表打开某道菜时参数保留。拖拽导入对话框保存后也会跳到 `/recipes?new=…`。 |
| 3.1 "查看"链接 | 通过路由 state 把模板 id 传给 Templates 页，打开时直接选中该模板。 |
| 界面语言 | 和应用其他部分一致，界面文字用英文（例如 Toast 为"Imported 3, replaced 1, skipped 1"）。 |
