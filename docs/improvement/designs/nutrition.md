# 设计：营养信息

[← 返回索引](../README.md) · 对应条目：[阶段三](../05-roadmap.md#阶段三迈向远期规划)"营养信息" · 依赖：[内置 LLM 抽取](./llm-extraction.md)（用于给已有菜谱补估算） · 状态：**已实施（2026-11-28），待用真实模型确认估算质量**（决策见第 8 节，实施记录见第 9 节）

## 1. 目标

- 每道菜可以带一份**每人份的营养估算**：热量、蛋白质、脂肪、碳水化合物，可选膳食纤维和钠。
- 新导入的菜谱由 LLM 和其他内容**一起抽取**（导入 schema 增加可选的 `nutrition` 字段）。
- 已有的菜谱可以在详情页点一下"估算营养"，由内置 LLM 根据配料表估算。
- 所有数字都明确标为**估算值**，不做精确的营养计算。

**不在本期范围**：配料级别的营养数据库、精确计算、每日营养目标和汇总（等[周计划](./meal-plan.md)稳定后再考虑）、过敏原标记。

## 2. 数据模型

```sql
ALTER TABLE recipes ADD COLUMN nutrition_kcal      DECIMAL(8,1);
ALTER TABLE recipes ADD COLUMN nutrition_protein_g DECIMAL(8,1);
ALTER TABLE recipes ADD COLUMN nutrition_fat_g     DECIMAL(8,1);
ALTER TABLE recipes ADD COLUMN nutrition_carbs_g   DECIMAL(8,1);
ALTER TABLE recipes ADD COLUMN nutrition_fiber_g   DECIMAL(8,1);
ALTER TABLE recipes ADD COLUMN nutrition_sodium_mg DECIMAL(8,1);
ALTER TABLE recipes ADD COLUMN nutrition_source    VARCHAR(16);  -- IMPORTED | ESTIMATED | MANUAL
```

- 所有数值都是**每人份**（按 `base_servings` 的一份）。菜谱没有基础份量时，数值表示整道菜，并在界面上注明。
- 用独立的列而不是一个 JSON 字段，方便以后排序和筛选（"≤ 500 kcal"）。

## 3. 导入与编辑

- `recipe-extraction` 模板的 schema 和提示词新增可选字段：

  ```jsonc
  "nutrition": { "perServing": true, "kcal": 520, "proteinG": 32, "fatG": 18, "carbsG": 55,
                 "fiberG": 4, "sodiumMg": 900 }
  ```

  提示词要求：原文给出了营养数据就照抄；没有给出时**根据配料估算**，并且只在把握合理时填写。新增迁移按 V11 的做法刷新用户**未修改过**的内置模板。
- `ImportService` 读取 `nutrition`，数值非数字或为负时给出带 `path` 的警告（`nutrition.kcal`）。导入的数据 `nutrition_source = IMPORTED`。
- `RecipeUpsertRequest` 新增 `nutrition` 对象；编辑页 Basics tab 新增一组可折叠的"Nutrition (per serving)"输入框，手动修改后 `nutrition_source = MANUAL`。
- 本应用的 JSON 导出包含营养数据（它属于菜谱内容，不是个人数据），导出格式版本升到 3。

## 4. 估算（依赖内置 LLM）

- 新增接口 `POST /api/recipes/{id}/nutrition/estimate`：把标题、份量和配料表（名称、数量、单位）发给[内置 LLM](./llm-extraction.md)，要求只返回上面的 `nutrition` 对象；结果**不直接保存**，先返回给前端预览。
- 详情页显示估算结果和"保存 / 放弃"，保存后 `nutrition_source = ESTIMATED`。
- 没有配置 LLM 时不显示"估算营养"按钮。

## 5. 界面

- **详情页**：配料区下方新增"Nutrition"小卡片：

  ```
  营养（每人份，估算）   520 kcal · 蛋白质 32 g · 脂肪 18 g · 碳水 55 g
  ```

  随份量调整**不变**（始终是每人份）。没有数据时显示"Estimate nutrition"按钮（配置了 LLM 时）或者不显示。
- **列表**：本期不显示，也不增加筛选（见决策 N3）。
- **导出的 HTML**：在配料下方带上营养一行。

## 6. 测试

- 后端：导入读取 `nutrition`（含字符串数字、负数警告）；内置模板示例带营养数据且无警告（`BuiltinTemplateTest`）；估算接口用模拟的 LLM 返回；保存时 `nutrition_source` 正确。
- 前端：显示格式（缺少的字段不显示）；编辑页营养输入的转换。

## 7. 验收标准

- [x] 新导入的菜谱带营养估算，详情页显示为"每人份，估算"。（用模拟的 OpenAI 兼容服务验证；真实模型给出的数值是否靠谱见第 9 节）
- [x] 已有菜谱可以一键估算，确认后保存。
- [x] 可以在编辑页手动修改。
- [x] 导出、备份、再导入后营养数据不丢失。

## 8. 决策记录

| # | 问题 | 结论（2026-11-28，均采用默认做法） |
|---|---|---|
| N1 | 记录哪些营养素 | **热量、蛋白质、脂肪、碳水必填项之外再加膳食纤维和钠**（都可以为空）。再多（维生素等）估算误差太大，意义不大 |
| N2 | 按每人份还是整道菜存储 | **每人份**，与大多数营养标签一致；没有基础份量时按整道菜并注明 |
| N3 | 列表是否显示热量、是否支持按热量筛选 | **本期不做**，先看数据质量 |
| N4 | 导入时是否让 LLM 在原文没有数据时自行估算 | **允许估算**，并在界面上统一标注"估算"。不允许的话，绝大多数视频菜谱都不会有营养数据 |

## 9. 实施记录（2026-11-28）

### 验证

- **后端**：`mvn test` 共 86 个用例全部通过（新增 8 个，另在 `BuiltinTemplateTest` 里加了断言）。
  - `ImportServiceTest`（新增 3 个）：
    - 能读出 `"1,200 kcal"`、`"约55g"` 这类字符串数字，小数保留一位。
    - 负数和读不出的值留空，并给出带 `path` 的警告（`nutrition.fatG`、`nutrition.fiberG`）；不认识的子字段（如 `sugarG`）给出 `path` 为 `nutrition` 的警告。
    - `perServing: false` 时按份量折算成每人份；没有份量时保持整道菜的数值；全部为空时 `nutrition` 为 null。
    - 本应用导出的文件再导入时，保留原来记录的来源（如 `MANUAL`）。
  - `BuiltinTemplateTest`：内置示例带营养数据，导入后仍然没有任何警告。
  - `NutritionEstimateIntegrationTest`（新增 5 个）：用 JDK 自带的 `HttpServer` 模拟 OpenAI 兼容接口（同 `ImportExtractIntegrationTest`），覆盖：
    - 请求内容：system 是估算提示词，user 是标题、份量和配料（缺少用量的标注 "amount not stated"）。
    - 回复带代码块和说明文字时也能取出 JSON；估算结果来源为 `ESTIMATED`，但在保存前不会写入数据库；保存后来源为 `ESTIMATED`。
    - 没有份量时，保留模型给出的整道菜数值。
    - 未配置 LLM 返回 404；没有配料返回 400；回复里没有可用数值时返回 422，并附带模型原文。这些情况下都不会多发请求。
    - 编辑页保存时：数值没变的保留原来源，改过的变为 `MANUAL`，全部清空则清除营养数据。
    - 导入覆盖已有菜谱时，来源为 `IMPORTED`。
- **前端**：`npx vitest run` 共 113 个用例全部通过（新增 6 个）。
  - `nutrition.test.ts`：显示顺序固定，缺少的字段不显示；没有任何数值时视为没有营养数据；标签始终注明"估算"，没有份量时显示 "Whole recipe"。
  - `recipeDraft.test.ts`：编辑页营养输入的转换（未改动时保留来源、改动后变为 `MANUAL`、负数和空白变为 null、全部清空时为 null），完整往返用例也加上了营养数据。

  `tsc -b`、`npm run lint`、`prettier --write src` 均无问题。
- **端到端**（临时数据库，后端 18088 跑打包后的 jar，前端 15173，Node 写的 OpenAI 兼容替身服务 18099，按模型名返回：带营养的中文菜谱、营养值含负数和字符串、估算结果、估算里没有数字）：
  - **迁移**：新库从 V1 迁移到 V16，Hibernate `validate` 通过；内置的"Recipe extraction"模板已带 `nutrition`。
  - **导入（验收第 1 条）**：在 Import 页粘贴中文字幕点 Extract，预览的概要行显示 "320 kcal"，展开后显示 "Nutrition · Per serving · estimated" 和六项数值。保存后，详情页配料下方出现营养卡片，中文没有乱码。调整份量后数值不变。
  - **警告定位**：模型返回 `"fatG": -3` 和 `"kcal": "约 450 kcal"` 时，kcal 读成 450，脂肪留空，并出现警告 "nutrition.fatG cannot be negative"。点击警告后，编辑表单的营养分组自动展开，脂肪输入框高亮并获得焦点。
  - **估算（验收第 2 条）**：
    - 没有营养数据的菜谱显示 "Estimate nutrition"。点击后显示 "estimated by AI · not saved" 的预览和 Save / Discard。
    - 点 Discard 后恢复为按钮；再估算一次并点 Save，刷新后仍在，来源为 `ESTIMATED`。
    - 替身服务日志显示 user 消息为 "Recipe: 葱油拌面 / Serves: 2 人份 / - 200 g 细面 … / - 白糖 (amount not stated; 少许)"。
  - **编辑页（验收第 3 条）**：营养分组有数据时默认展开。把热量改成 395 后自动保存，来源变为 `MANUAL`，详情页显示 "estimate, edited"。另一道导入的菜谱只改标题并自动保存后，来源仍是 `IMPORTED`。
  - **导出、备份、再导入（验收第 4 条）**：
    - 按 v3 导出格式再导入，预览中营养数值和来源（`MANUAL`）都保留，没有警告。
    - 先建备份，再清空营养数据，然后恢复备份，营养数据又回来了。
    - 导出的 HTML 在配料栏下方有营养一行。
  - **未配置 LLM**：估算接口返回 404；没有营养数据的菜谱既不显示按钮，也不显示卡片。
  - **布局**：详情页在 360 宽度下没有横向滚动。
- **还需要你确认**：用真实模型（例如 DeepSeek）导入或估算几道常做的菜，看看数值是否大致合理；如果偏差很大，可以调整估算提示词（`NutritionEstimateService.PROMPT`）或模板里 `nutrition` 的描述。

### 与设计不同或需要补充的地方

| 条目 | 实际做法 |
|---|---|
| §2 数据模型 | 迁移为 `V16__recipe_nutrition.sql`。列和设计一致；同一个迁移里按 V11 的做法删除用户**未修改过**的内置模板，由 `seedBuiltins()` 按新的 classpath 版本重新创建。 |
| §3 提示词 | "Recipe extraction"模板复制和发给内置 LLM 的提示词实际上就是 `schema.json`（`prompt.md` 只是参考文本，没有被代码使用）。所以营养的说明写在 `schema.json` 里 `nutrition` 的 `description` 中：原文给了就照抄，否则在有把握时根据配料估算，单项估不出就不填，不知道份量时给整道菜并设 `perServing: false`。`prompt.md` 也同步加了字段和第 9 条规则。 |
| §3 读取规则 | `ImportService.readNutrition` 接受数字，也接受 `"520 kcal"`、`"1,200"`、`"约55g"` 这类字符串，取其中第一个数字。另外接受常见别名：`calories`、`protein`、`fat`、`carbs`/`carbohydrates`、`fiber`/`fibre`、`sodium`。<br>`perServing: false` 且有份量时，导入时就折算成每人份（设计没写这种情况）。<br>超过 999,999 的值视为不合理，留空并给出警告。所有数值保存时保留一位小数。 |
| §3 来源 | `nutrition` 对象带可选的 `source` 字段，规则如下：<br>• 导入时一律为 `IMPORTED`；本应用自己导出的文件保留原来的来源，这样备份、导出后再导入不会把"手动修改"变回"导入"。<br>• 编辑页改动任意一项营养数值，前端就把来源设为 `MANUAL`。<br>• 不带来源保存时，后端规则为：数值和原来相同则保留原来源，不同则设为 `MANUAL`。这样只改标题等其他字段的自动保存不会改变来源。 |
| §4 接口 | `POST /api/recipes/{id}/nutrition/estimate` 返回 `{nutrition, model, elapsedMs}`，`nutrition.source` 为 `ESTIMATED`。保存使用新增的 `PUT /api/recipes/{id}/nutrition`，只更新营养数据，请求体为空对象时清除营养数据。<br>估算请求没有做取消功能（导入抽取有），因为请求内容很短。<br>没有配料时返回 400。回复里没有可用数值时，和导入抽取一样返回 422，并附带 `reply`。 |
| §4 估算提示词 | 估算提示词写在 `NutritionEstimateService.PROMPT` 里，不放进模板库：它不是导入格式，用户也不需要编辑。提示词要求数值按每人份给出，没有份量时按整道菜；缺少用量的配料按家常用量估算；油炸用油只算吸收的部分。 |
| §5 界面 | 详情页的营养卡片放在配料栏下方。标签根据来源显示：`IMPORTED` 为 "estimated"，`ESTIMATED` 为 "estimated by AI"，`MANUAL` 为 "estimate, edited"，都注明是估算值。没有份量时显示 "Whole recipe" 而不是 "Per serving"。<br>已经有营养数据的菜谱不再显示估算按钮（按设计）；要重新估算，先在编辑页清空营养数据。<br>导入预览的概要行会显示热量，展开后显示完整的营养一行（设计里没有提到导入预览）。 |
| §3 编辑页 | Basics 页签最下方新增一个可折叠的 "Nutrition (per serving)" 分组，用的是原生 `<details>`。有数据时、或者是从导入警告跳转过来时，默认展开；折叠时标题旁边显示已填写几项。 |
| §3 导出 | 导出格式升到 v3。本应用导出的 JSON 通过 `detailToUpsert` 带上 `nutrition`；编辑页加载数据也经过这个函数，所以营养数据不会在保存时被清掉。整库备份是 H2 的 SCRIPT 导出，新增的列自动包含在内，不需要额外处理。 |
| 实现中顺带的改动 | `RecipeUpsertRequest` 末尾新增 `nutrition` 参数，相应更新了 7 个测试文件里构造它的位置。 |
