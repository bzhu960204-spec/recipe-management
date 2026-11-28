# 03 · 代码结构与可维护性

[← 返回索引](./README.md)

| # | 优先级 | 问题 | 建议 |
|---|---|---|---|
| C1 | P1 | `frontend/src/features/recipes/RecipeForm.tsx` 有 1356 行，包含 draft 转换、拖拽、JSON 粘贴、自动保存和 4 个 tab | 按 tab 拆成子组件（`BasicsTab`、`IngredientsTab`、`StepsTab`、`NotesTab`）；自动保存抽成 `useAutoSave` hook；`toDraft`、`toUpsert`、`groupIngredients` 等纯函数移到 `lib/recipeDraft.ts` 并补单元测试。 |
| C2 | P1 | 每次保存都删除并重建全部配料和步骤（`Recipe.replaceIngredients / replaceSteps`），配料和步骤的 id 每次都变。编辑页失焦自动保存时也一样 | 按 `refKey` 做差量更新：已有的就更新，新增的就插入，消失的才删除。以后的购物清单（U5.2）、做菜记录（U7.1）、营养数据如果引用配料 id，这一点必须先解决。 |
| C3 | P2 | 列表有 N+1 查询：`RecipeSummaryResponse.from` 访问了懒加载的 `ingredients.size()` 和 `category`，一页 50 条大约多出 100 次 SQL | 用 `@Formula` 统计配料数，对分类用 fetch join（`@EntityGraph`）或 `@BatchSize`。 |
| C4 | P2 | 前端类型 `lib/types.ts` 和后端 DTO 手工同步（[B2](./01-bugs.md#b2-导入后分类不刷新) 就是这类漂移） | 引入 springdoc-openapi，用 `openapi-typescript` 生成前端类型；或者至少把类型对照写进约定。 |
| C5 | P2 | 测试覆盖低：后端只有 `IngredientParserTest` 和 `BuiltinTemplateTest`，前端只有 3 个纯函数测试 | 优先给导入（preview 和 commit）、保存（upsert 往返）、搜索补集成测试（`@SpringBootTest` 配内存 H2）；前端给 CookMode 和 RecipeForm 补少量 Testing Library 测试。 |
| C6 | P2 | 没有 ESLint 和 Prettier | 加上基础配置和 `npm run lint`（`eslint-plugin-react-hooks` 能提前发现 B3 这类依赖问题）。 |
| C7 | P3 | 遗留代码 | `recipe_steps.image_key` 没有用到；`pom.xml` 里已无 actuator 依赖，但 `SecurityConfig` 里还放行着 `/actuator/health`；`AppShell.NAV_ITEMS` 里有 `ready: false` 的占位项；`ImportService.toRecipe` 构造未分类条目时用了 14 个位置参数，可以改成工厂方法。 |
| C8 | P3 | `IngredientParser` 不认中文数量词 | 补充"半"、"一"到"十"、"两"、"少许"、"适量"等，与 U2.3 中文单位一起做。 |
