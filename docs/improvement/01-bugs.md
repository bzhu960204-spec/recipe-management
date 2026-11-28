# 01 · 现有 Bug

[← 返回索引](./README.md)

| # | 优先级 | 问题 |
|---|---|---|
| [B1](#b1-列表最多只显示-50-条) | P0 | 列表最多只显示 50 条 |
| [B2](#b2-导入后分类不刷新) | P0 | 导入后分类不刷新 |
| [B3](#b3-详情页的份量和笔记被意外重置) | P0 | 详情页的份量和笔记被意外重置 |
| [B4](#b4-批量导入不是原子的) | P0 | 批量导入不是原子的 |
| [B5](#b5-换图时可能丢图) | P1 | 换图时可能丢图 |
| [B6](#b6-搜索范围和注释不符) | P1 | 搜索范围和注释不符 |
| [B7](#b7-远程请求放在数据库事务里) | P2 | 远程请求放在数据库事务里 |
| [B8](#b8-编辑旧菜谱会复制出同名分类) | P0 | 编辑旧菜谱会复制出同名分类（阶段一之后发现） |

---

## B1 列表最多只显示 50 条

- **优先级**：P0
- **位置**：`frontend/src/features/recipes/RecipesPage.tsx`、`backend/.../web/RecipeController.java#search`
- **复现**：库里有超过 50 道菜谱时，打开 Recipes 页，从第 51 条开始在列表里看不到；顶部显示的总数（`totalElements`）却是正确的。
- **原因**：后端分页默认 `size=50`；前端 `useRecipes` 只请求第 0 页，只渲染 `content`，没有翻页或继续加载的逻辑。
- **修复方案**：
  - 推荐：改用 `useInfiniteQuery`，滚动到底部时请求下一页（`IntersectionObserver` 哨兵元素）。
  - 简单替代：个人量级下，可以让前端直接请求 `size=200`（后端上限），超过 200 条时再改成无限滚动。
- **验收**：造 60 条以上的数据，确认全部可以浏览到，切换筛选后从第一页重新开始加载。

## B2 导入后分类不刷新

- **优先级**：P0
- **位置**：`frontend/src/features/recipes/queries.ts` → `useImportCommit`
- **复现**：导入一道带有新分类的菜谱，回到 Recipes 页，分类墙上没有出现这个新分类，数量也没有变化，刷新页面后才正常。
- **原因**：`onSuccess` 里刷新的是 `['tags']`。V7 迁移把 tags 改成了 categories，这里漏改了。
- **修复方案**：改为 `invalidateQueries({ queryKey: ['categories'] })`。顺带全局搜索一下其他残留的 `tags` 引用。
- **验收**：导入后不刷新页面，分类墙立即更新。

## B3 详情页的份量和笔记被意外重置

- **优先级**：P0
- **位置**：`frontend/src/features/recipes/RecipeDetail.tsx`
- **复现**：
  1. 打开一道菜，把份量从 2 调到 4，在 My notes 里输入文字，先不要让输入框失焦。
  2. 点击收藏按钮（或者上传封面）。
  3. 份量回到 2，刚才输入的笔记被覆盖成服务器上的旧内容。
- **原因**：`useEffect(() => { setServings(...); setNotes(...) }, [recipe])` 依赖的是整个 recipe 对象。收藏、换图等操作通过 `setQueryData` 写入新对象后，这个 effect 会再次执行。
- **修复方案**：只在 `recipe.id` 变化时（也就是切换到另一道菜时）初始化份量和笔记。比如用 `useRef` 记录上次初始化的 id，或者把详情组件的 `key` 设为 `recipe.id`，再用惰性初始化的 `useState`。
- **验收**：按复现步骤操作，份量和未保存的笔记都保持不变。

## B4 批量导入不是原子的

- **优先级**：P0
- **位置**：`backend/.../web/ImportController.java#commit`
- **复现**：一次导入 3 道菜，让第 2 道校验失败（比如有一条配料的 `name` 超过 255 字符）。前端提示导入失败，但第 1 道已经入库；修正后再导入一次，第 1 道就重复了。
- **原因**：controller 没有事务，循环调用的 `recipeService.create` 每次都是独立事务。
- **修复方案**：在 `RecipeService`（或新建 `ImportCommitService`）里加一个 `@Transactional createAll(ownerId, List<RecipeUpsertRequest>)`，由 controller 调用。注意：`CategoryService.resolveOrCreate` 是在同一个事务里执行的，回滚时新建的分类也会一起撤销，这正是期望的行为。
- **验收**：按复现步骤操作，失败后数据库里一条都没有新增。

## B5 换图时可能丢图

- **优先级**：P1
- **位置**：`RecipeService.update`、`setImageKey`、`setImageFromSource`
- **复现**（偶发）：更换封面时，如果事务在删除旧文件之后失败（比如 flush 时出错），数据库回滚后仍然指向旧 key，但旧文件已经被删了，详情页显示破图。
- **原因**：`imageStorage.deleteQuietly(previous)` 在事务提交前同步执行。
- **修复方案**：把删除放到事务提交之后执行，例如 `TransactionSynchronizationManager.registerSynchronization(... afterCommit ...)`，或者发布事件、由 `@TransactionalEventListener(phase = AFTER_COMMIT)` 处理。反过来，如果事务回滚，应该删掉刚写入的新文件，否则会留下孤儿文件（影响较小，可选）。
- **验收**：用单元测试模拟事务回滚，确认旧文件仍然存在。

## B6 搜索范围和注释不符

- **优先级**：P1
- **位置**：`backend/.../repository/RecipeSpecifications.java#matchesText`
- **现象**：注释写的是"匹配标题、描述或任意配料名"，实际匹配的是 `title`、`sourceName` 和配料名，**没有匹配 description**，也不搜步骤和笔记。
- **修复方案**：按 [U3.5](./02-usability.md#23-浏览与查找) 确定最终搜索范围（建议包括 title、description、sourceName、配料名、步骤内容和 personalNotes），再同步更新代码和注释。另外，用户输入里的 `%` 和 `_` 要转义，避免被当成 LIKE 通配符。
- **验收**：只在描述里出现的词也能搜到对应菜谱。

## B7 远程请求放在数据库事务里

- **优先级**：P2
- **位置**：`RecipeService.setImageFromSource`
- **现象**：抓取 YouTube 封面最多会尝试 3 种清晰度，每次连接超时 5 秒、请求超时 10 秒。在这段时间里一直持有数据库事务和连接。
- **修复方案**：先在事务外校验菜谱归属、下载并保存图片，再开一个短事务更新 `imageKey`。
- **验收**：功能行为不变；代理不可用时，报错仍然清晰。

## B8 编辑旧菜谱会复制出同名分类

- **优先级**：P0
- **发现时间**：阶段一端到端验证时（2026-11-28），在数据库副本上编辑"炸鱼柳"之后，出现了两个都叫"鱼"的分类。
- **位置**：`backend/.../service/CategoryService.java#resolveOrCreate`、已有数据中的 `categories.slug`
- **原因**：早期的 `Slugs.of` 会把所有中文字符都去掉，因此"鱼"这类中文名的 slug 都变成了 `item`（实际数据中有一条：id 1，owner 33，slug `item`）。后来 slug 规则改为保留中文，但旧数据没有重新计算。保存菜谱时，`resolveOrCreate("鱼")` 用新规则算出的 slug `鱼` 去查找，找不到，于是新建了一个同名分类，并把菜谱挂到新分类上，旧分类变成 0 道菜。
- **影响**：每一道使用旧 slug 分类的菜谱，第一次编辑或自动保存后都会出现这种情况。目前真实数据库还**没有**产生重复，但只要编辑一次就会出现。
- **修复方案**：
  1. `resolveOrCreate` 按 slug 找不到时，再按名称（忽略大小写，去掉首尾空格）查找一次，找到就沿用已有的分类。
  2. 新增 Java 迁移：对每个分类重新计算 `Slugs.of(name)`，与现有 slug 不一致并且同一用户下没有冲突时就更新；有冲突（已经出现重复）时把菜谱合并到较早的分类，然后删除重复的那个。
- **验收**：用旧 slug 的数据编辑菜谱，不会产生新的分类；迁移后同一用户下没有同名分类。
- **已修复（2026-11-28）**：两项修复都已完成，迁移为 `V10__normalize_category_slugs`，测试见 `CategorySlugIntegrationTest`。用真实数据的副本验证过：id 为 1 的分类 slug 从 `item` 变为 `鱼`，没有产生重复。合并重复分类时，如果两个分类都有封面，被删掉那个的封面文件会留在磁盘上（无害，以后可以统一清理）。

> **提醒**：已经执行过的 Flyway 迁移文件（`V1`–`V8`）不要再修改，哪怕只是注释。Flyway 会校验 checksum，修改后已有数据库启动会失败。在 Windows PowerShell 5 里用 `Get-Content` 查看这些文件时，中文和破折号会显示成乱码，但这只是显示问题，文件本身是正常的 UTF-8。
