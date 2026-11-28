# 设计：做菜记录与"想做"清单

[← 返回索引](../README.md) · 对应条目：[U7.1、U7.2、U7.3](../02-usability.md#27-记录与回顾)，以及 [U6.6](./cook-mode-v2.md#46-完成收尾u66) 的"记一笔"入口 · 状态：**已确认（2026-11-28），待实施**（决策见第 8 节）

## 1. 目标

- 回答这几个问题：**"这道菜做过没有？上次做得怎么样？上次改了什么？"**
- 区分**"好吃"（收藏）**和**"想试"（想做）**，让"今天做什么"有一个现成的候选清单。
- 为以后的周计划（阶段三）积累数据：做菜频率、常做的菜。

**不在本期范围**：统计仪表盘（U7.3 只提供数据接口，界面以后再做）、与周计划联动、分享做菜记录。

## 2. 数据模型

新增迁移（版本号按实施顺序分配）：

```sql
CREATE TABLE cook_logs (
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    recipe_id  BIGINT        NOT NULL,
    cooked_on  DATE          NOT NULL,
    rating     SMALLINT,                 -- 1–5，可以为空
    servings   DECIMAL(12, 4),           -- 这次做了几人份
    notes      CLOB,                     -- 这次的调整、心得
    image_key  VARCHAR(160),             -- 成品照片
    created_at TIMESTAMP     NOT NULL,
    updated_at TIMESTAMP     NOT NULL,
    CONSTRAINT fk_cook_logs_recipe FOREIGN KEY (recipe_id) REFERENCES recipes (id) ON DELETE CASCADE,
    CONSTRAINT ck_cook_logs_rating CHECK (rating IS NULL OR rating BETWEEN 1 AND 5)
);
CREATE INDEX idx_cook_logs_recipe ON cook_logs (recipe_id, cooked_on);

ALTER TABLE recipes ADD COLUMN want_to_cook BOOLEAN NOT NULL DEFAULT FALSE;
```

- 记录的所有者通过菜谱推出（`recipe.owner`），不另存 `owner_id`。所有查询都先校验菜谱的归属，沿用 `RecipeService.require` 的做法。
- `Recipe` 实体新增：
  - `wantToCook`。
  - 只读的 `@Formula`：`cookCount`（做过的次数）和 `lastCookedOn`（最近一次做的日期）。做法同阶段一的 `ingredientCount`，列表页不会因此产生 N+1 查询。
- 删除菜谱时，记录随之级联删除；记录里的照片沿用 B5 的做法，在事务提交后再删除。

## 3. 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/recipes/{id}/cooks` | 这道菜的记录，按日期倒序 |
| POST | `/api/recipes/{id}/cooks` | 新增一条：`{cookedOn, rating?, servings?, notes?}` |
| PUT | `/api/recipes/{id}/cooks/{logId}` | 修改 |
| DELETE | `/api/recipes/{id}/cooks/{logId}` | 删除，同时删除照片 |
| POST | `/api/recipes/{id}/cooks/{logId}/image` | 上传成品照片（复用 `ImageStorageService`） |
| PUT | `/api/recipes/{id}/want-to-cook` | `{wantToCook: boolean}`，同收藏的接口形式 |
| GET | `/api/cooks?from=&to=` | 时间范围内的全部记录，附带菜名。U7.3 统计和以后的周计划会用到 |

**列表接口扩展**（`GET /api/recipes`）：

- 摘要新增 `cookCount`、`lastCookedOn`、`wantToCook` 字段。
- 新增筛选：`wantToCook=true`（想做）、`neverCooked=true`（没做过）。
- 新增排序：`lastCookedOn,desc`（最近做过）、`cookCount,desc`（做得最多）。没有记录的菜谱排在最后，阶段一已经配置了空值排在最后。
- **实现风险**：Spring Data 按 `@Formula` 属性排序是否可行，需要在实现时用集成测试验证。如果不行，改为在 Specification 里用子查询表达式排序。

**新增记录后的联动**：如果这道菜标记了"想做"，自动取消标记，并在响应里告知前端，前端用 Toast 提示"已从想做清单移除"并提供撤销。

## 4. 界面

### 4.1 详情页

- 标题下方的信息行新增一项："做过 3 次 · 上次 11月20日 ★★★★"。没做过的不显示。
- 右上角在收藏按钮旁边新增 **"想做"**按钮（书签图标），交互和收藏一致。
- 在"My notes"上方新增 **"做菜记录"**区块：
  - **"记一笔"**按钮打开对话框，包含：日期（默认今天）、评分（5 颗星，可以不填）、份量（默认取当前份量）、这次的调整和心得、照片（可以拖入或选择）。
  - 记录列表：日期、星级、心得的前两行、照片缩略图。点击可以编辑，"⋯"菜单里可以删除（删除前用确认框）。
  - 默认只显示最近 3 条，其余的通过"展开全部"查看。
- **与"My notes"的区别**：My notes 是长期有效的心得（"盐少放一半"），做菜记录对应某一次做菜（"11月20日，火太大有点焦"）。界面上用小字说明这个区别。

### 4.2 Cook Mode

收尾页（[cook-mode-v2 §4.6](./cook-mode-v2.md#46-完成收尾u66)）的"写笔记"按钮改为 **"记一笔"**：直接打开同一个对话框，日期为今天，份量取 Cook Mode 中的当前份量，心得框里预先填入"用时 45 分钟"。

### 4.3 列表

- 筛选面板新增两个选项：**想做**、**没做过**。
- 排序新增：**最近做过**、**做得最多**。
- 列表行在时间旁边显示小字"做过 3 次"，想做的菜显示书签图标。

## 5. 备份与导出

- 整库备份（D1）自动包含新表和照片，不需要改动。
- 菜谱 JSON 导出（`recipeExport.ts`，用于分享）**不包含**做菜记录和"想做"标记，因为这些属于个人数据。

## 6. 测试

- 后端集成测试：
  - 增删改查都校验菜谱归属：其他用户的菜谱返回 404。
  - 删除菜谱时级联删除记录，照片在事务提交后删除。
  - 摘要中的 `cookCount` 和 `lastCookedOn` 正确。
  - 按最近做过、做得最多排序正确，没有记录的排在最后。
  - 新增记录后"想做"标记被自动取消。
- 前端：记一笔对话框的表单校验（评分 1–5、日期不能晚于今天）。

## 7. 验收标准

- [ ] 在详情页和 Cook Mode 收尾页都可以"记一笔"，并且可以附带照片。
- [ ] 详情页显示做过几次、上次是哪天、上次的评分。
- [ ] 可以标记"想做"，在列表中可以筛选出来；记一笔之后自动取消标记。
- [ ] 列表可以按最近做过和做得最多排序，也可以筛选没做过的菜。
- [ ] 删除一条带照片的记录后，照片文件也被删除。

## 8. 决策记录

| # | 问题 | 结论（2026-11-28，均采用默认做法） |
|---|---|---|
| L1 | 新增做菜记录后，是否自动取消"想做"标记 | 自动取消，并提供撤销 |
| L2 | 评分是否必填 | 不必填 |
| L3 | "My notes"和做菜记录分开，还是合并成一个 | 分开：My notes 是长期心得，记录对应某一次做菜 |
