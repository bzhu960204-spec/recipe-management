# 05 · 路线图

[← 返回索引](./README.md)

完成一项就勾选一项。各项编号对应的详情见 [01-bugs](./01-bugs.md)、[02-usability](./02-usability.md)、[03-code-structure](./03-code-structure.md)、[04-data-ops](./04-data-ops.md)。

## 阶段一：全面升级（地基）✅ 已完成（2026-11-28）

完成情况和实现时的补充说明见文末的[阶段一实施记录](#阶段一实施记录)。

**修 Bug**
- [x] B1 列表分页或无限滚动
- [x] B2 导入后刷新 categories
- [x] B3 详情页状态只在切换菜谱时初始化
- [x] B4 批量导入放进单个事务
- [x] B5 旧图片在事务提交后再删除
- [x] B6 搜索范围修正，转义 LIKE 通配符
- [x] B7 远程抓图移出事务

**数据基础**
- [x] C2 配料和步骤按 `refKey` 差量更新
- [x] U2.1 拆出 `tips` 字段
- [x] U2.3 + C8 中文单位和数量词

**结构治理**
- [x] C1 拆分 `RecipeForm`
- [x] C3 修 N+1 查询
- [x] C5 核心流程集成测试
- [x] C6 ESLint 和 Prettier
- [x] C7 清理遗留代码（`recipe_steps.image_key` 保留，见实施记录）

**备份与运维**
- [x] D1 一键备份和恢复（设计见 [designs/backup-restore.md](./designs/backup-restore.md)）
- [x] D4 补 `stop-dev.cmd` 和 `stop-prod.cmd`

**基础体验**
- [x] U3.2 搜索防抖，保留上次结果
- [x] U3.3 / U3.4 排序和难度筛选
- [x] U9.1 统一 Toast 和确认弹窗
- [x] U9.2 登录有效期延长到 30 天
- [x] U9.3 字体打包到本地
- [x] U9.4 PWA manifest 和图标（未包含 service worker 和离线缓存，留到阶段二）

## 阶段二：功能性与使用性专项 ✅ 已完成（2026-11-28）

每一组都对应一份设计文档，**按下面的顺序实施**。顺序由依赖关系决定：Cook Mode 的 `StepCard` 和烹饪会话会被详情页复用；做菜记录的"记一笔"会接到 Cook Mode 的收尾页；列表上的"做过 N 次"依赖做菜记录。设计文档的状态标在各组标题里。

**0. 先修**
- [x] B8 编辑旧菜谱会复制出同名分类（P0，阶段一之后发现；V10 迁移和名称兜底）

**1. Cook Mode 2.0**：[designs/cook-mode-v2.md](./designs/cook-mode-v2.md)（✅ 已实施，实施记录见设计文档第 11 节；声音、振动、常亮需要在真机上确认）
- [x] U6.2 路由和进度持久化（含 U5.1 配料勾选和份量共用会话）
- [x] U6.1 多计时器（同时修复导出 HTML 计时器在后台走慢的问题）
- [x] U6.3 / U6.4 / U6.5 大按钮、滑动、字号、配料抽屉、°C 和 °F
- [x] U6.6 完成收尾；U4.1 详情页复用 `StepCard`

**2. 详情页增强**：[designs/recipe-detail-v2.md](./designs/recipe-detail-v2.md)（✅ 已实施，实施记录见设计文档第 8 节；视频实际播放需要在网络正常的浏览器上确认）
- [x] U4.2 嵌入视频，步骤按视频时间跳转（V11 新增 `video_seconds`，并刷新内置模板）
- [x] U4.3 按手头配料反推份量
- [x] U4.4 单位换算（原单位 / 公制；另加 V12 回填旧数据的 `canonical_unit`）
- [x] U4.5 笔记自动保存；U8.3 编辑页离开提醒
- [x] U4.6 标签页标题

**3. 导入工作流**：[designs/import-workflow.md](./designs/import-workflow.md)（✅ 已实施，实施记录见设计文档第 9 节）
- [x] U1.1 一键复制提示词
- [x] U1.2 粘贴自动预览，清理代码块和说明文字
- [x] U1.3 导入查重（跳过、覆盖、另存为新）
- [x] U2.2 警告直接定位到字段
- [x] U2.4 / U2.5 / U2.6 完整预览、逐条选择、保存后的反馈

**4. 做菜记录**：[designs/cooking-log.md](./designs/cooking-log.md)（✅ 已实施，实施记录见设计文档第 9 节）
- [x] U7.1 做菜记录（含照片，接入 Cook Mode 收尾页）
- [x] U7.2 想做清单
- [x] U7.3 统计数据接口（界面已在"后续"第 2 项实现，见 [cooking-stats](./designs/cooking-stats.md)）

**5. 查找与分类**：[designs/discovery.md](./designs/discovery.md)（✅ 已实施，实施记录见设计文档第 9 节）
- [x] U3.8 分类管理（改名、合并、拖拽排序，适配触屏）
- [x] U3.6 按手头食材找菜
- [x] U3.7 列表信息补充、网格视图
- [x] U3.9 随便来一道
- [x] U3.5 搜索多个词按 AND 匹配、NFKC 规范化

**不单独设计的小项**
- [x] ~~U8.1 批量粘贴解析配料、折叠视图~~：已经存在（复核时发现）。剩下的小问题：前端粘贴解析还不认"半"、"两"等中文数字（已解决，2026-11-28：规则和后端 `IngredientParser` 一致，只在中文单位前识别，支持写在行首的"两大勺 生抽"和写在行尾的"鸡蛋 两个"，"五花肉"这类名称不会被拆开）
- [x] ~~U8.2 用配料芯片关联步骤~~：已经存在
- [x] ~~U4.7 打印~~：导出的 HTML 已经可以打印
- [ ] U8.4 编辑历史（P3，待定）

## 阶段三：迈向远期规划

✅ 四项均已实施（2026-11-28）；第 3、4 项还需要用真实模型服务确认。

每一项都有设计文档（**已确认**），**按下面的顺序实施**：周计划要往购物清单里加东西；营养估算要用内置 LLM。

**1. 购物清单**：[designs/shopping-list.md](./designs/shopping-list.md)（✅ 已实施，实施记录见设计文档第 9 节）
- [x] U5.2 轻量购物清单（多道菜合并，按单位汇总）；U5.3 复制格式

**2. 一周饭菜计划**：[designs/meal-plan.md](./designs/meal-plan.md)（✅ 已实施，实施记录见设计文档第 9 节）
- [x] 早、中、晚三餐排餐（宽屏拖拽，手机"移到…"），一键生成采购清单，计划与做菜记录联动

**3. 内置 LLM 抽取**：[designs/llm-extraction.md](./designs/llm-extraction.md)（✅ 已实施，实施记录见设计文档第 9 节；还需要用真实模型服务和本机 Ollama 确认）
- [x] U1.4 粘贴字幕或其他原文，直接得到预览（OpenAI 兼容接口）

**4. 营养信息**：[designs/nutrition.md](./designs/nutrition.md)（✅ 已实施，实施记录见设计文档第 9 节；估算数值是否靠谱还需要用真实模型确认）
- [x] 导入 schema 加可选的 `nutrition` 字段，由 LLM 一起抽取；已有菜谱一键估算（V16 新增营养列，并刷新内置模板）

## 后续

候选项按价值排序。每一项先写设计文档，确认后再实施。

**1. 自动获取 YouTube 字幕**：[designs/youtube-subtitles.md](./designs/youtube-subtitles.md)（✅ 已实施，实施记录见设计文档第 9 节；已用真实的 yt-dlp 和 YouTube 验证，接真实 LLM 的完整流程还需要你确认）
- [x] 填入 YouTube 链接后一键获取字幕（带时间戳），再用内置 LLM 抽取

**2. 做菜统计**：[designs/cooking-stats.md](./designs/cooking-stats.md)（✅ 已实施，实施记录见设计文档第 9 节）
- [x] 统计界面：做菜次数、常做的菜、评分趋势、按分类、好久没做（U7.3 的界面部分，数据来自已有的 `GET /api/cooks`，不需要迁移）

**3. 升级 Spring Boot 4**：[designs/spring-boot-4.md](./designs/spring-boot-4.md)（✅ 已实施，实施记录见设计文档第 9 节；升级前的备份步骤见项目 README 的"Upgrading to Spring Boot 4"）
- [x] 从 3.4.4 升到 4.2.0（3.x 已经没有免费维护），H2 升到修复了丢数据问题的 2.5.252；接口输出和数据不变（三处有说明的差异）。Flyway 的 H2 版本警告通过调低一个日志级别去掉，原因见实施记录

**其他候选（还没有设计文档）**
- [ ] 周计划按天汇总热量；列表按热量筛选（决策 N3 当时推迟了）
- [ ] 离线缓存（PWA service worker；U9.4 的后半部分）
- [ ] U8.4 编辑历史（P3，待定）

---

## 阶段一实施记录

### 验证方式

- **后端**：`mvn test` 共 36 个用例全部通过，其中新增的集成测试覆盖了：差量更新后 id 保持不变、批量导入原子性、搜索范围和 `%` 转义、排序时空值排在最后、备份后能完整恢复、tips 的导入映射、中文配料解析。
- **前端**：`npm test` 共 40 个用例全部通过（新增 `recipeDraft.test.ts`）；`npm run lint`、`tsc -b`、`npm run format:check` 均无问题。
- **端到端**：用真实数据库的一份副本运行生产包，依次验证了：V9 迁移、自动备份、30 天 token、分页、中文步骤搜索、详情页状态（B3）、编辑页自动保存后 id 不变、拖拽排序、防抖（输入两个字只发一次请求）、筛选和排序、备份下载、通过界面恢复、路径穿越被拦截。

### 与原建议不同或需要补充的地方

| 条目 | 实际做法 |
|---|---|
| B1 | 用 `useInfiniteQuery` 每页加载 50 条，滚动到底部时自动加载下一页，同时保留"Load more"按钮作为兜底。 |
| B5 | 新增 `ImageStorageService.deleteAfterCommit`。顺带修复了分类封面：更换或删除分类时，旧封面文件以前从不清理。 |
| B6 | Hibernate 6 不允许对 CLOB 列（描述、步骤、笔记）使用 `lower()`，改用 H2 的 `LCASE` 函数。 |
| U3.3 | Spring Data JPA 不支持在 Criteria 查询上单独指定空值排序（会报 `nullsLast` 不支持），改为全局配置 `hibernate.order_by.default_null_ordering=last`，没有时间的菜谱在"Quickest first"里排在最后。 |
| U2.1 | 用 Java 迁移 `V9__recipe_tips` 回填数据：`personal_notes` 与导入原文中的 `notes` 完全一致的才移到 `tips`，改过的不动。导入时 LLM 输出的 `notes` 映射为 tips；本应用导出的文件（`format: kitchen-ledger/recipes`）里的 `notes` 仍是个人笔记。导出格式版本升到 2。 |
| U2.3 | 公制单位和勺类映射到与英文相同的标准单位（克→g、大勺→tbsp、小勺→tsp、杯→cup）。单独的"勺"含义不明确，计数词（个、片、瓣等）也无法换算，这些保留原样作为标准单位。中文数字只有在后面紧跟单位时才识别，避免把"五花肉"拆开。 |
| C2 | 配料按 `refKey` 复用原有行，步骤按位置复用原有行。 |
| C3 | 配料数用 `@Formula` 统计，分类在列表查询的 `findAll` 上通过 `@EntityGraph` 一并取出。 |
| C6 | 只启用经典的 `rules-of-hooks` 和 `exhaustive-deps` 规则。react-hooks v7 默认附带的 React Compiler 规则会把很多有意为之的写法标为问题，暂不启用。Prettier 配置了 `endOfLine: auto`，因为工作区是 CRLF。首次格式化改动了 24 个文件，大多只是换行调整。 |
| C7 | `recipe_steps.image_key` **保留**：步骤配图很可能在阶段二用到，现在删除还需要额外的迁移。已移除 actuator 残留、未实现的导航占位项，以及 `ImportService` 里冗长的位置参数构造。 |
| D1 | 按 [设计文档](./designs/backup-restore.md) 实现。上传大小限制放宽到 1GB 以支持恢复大备份，单张图片仍限制 8MB。 |
| U9.3 | 使用固定字重的 `@fontsource/inter` 和 `@fontsource/fraunces`，字体名不变，主题 CSS 不需要修改。Fraunces 的光学尺寸（opsz）轴不再可用，视觉差异很小。 |
| U9.4 | 提供了 manifest 和 SVG/PNG 图标，可以添加到主屏幕。还没有 service worker（离线缓存）。 |

### 实施中发现、留给后续的问题

- **重复的分类**：~~以为是遗留数据~~。后来查明是新发现的 Bug，记为 [B8](./01-bugs.md#b8-编辑旧菜谱会复制出同名分类)：旧的分类 slug 是 `item`，编辑菜谱时按新 slug 找不到，就新建了一个同名分类。验证时看到的重复分类是在数据库**副本**上编辑后产生的；真实数据库目前没有重复，但只要编辑一次就会出现，需要尽快修复。
- **未保存的笔记会丢**：详情页的笔记只在失焦时保存，如果直接刷新页面，没保存的内容会丢失。对应 U4.5 和 U8.3（已在阶段二第 2 组解决）。
- **Flyway 版本偏旧**：Flyway 启动时会警告"H2 2.3.232 比经过测试的版本新"。目前没有影响，以后升级 Spring Boot 时一并解决。（已处理，2026-11-28：升到 Spring Boot 4.2 后，最新的 Flyway 也只验证到 H2 2.3.232，警告只是换了措辞；现在调低了这一个日志类的级别，见 [spring-boot-4](./designs/spring-boot-4.md) 第 9 节。）
- **前端打包偏大**：前端主包约 666KB（gzip 后约 206KB），可以考虑按路由拆分代码。（已解决，2026-11-28：到阶段三结束时主包已涨到 808KB，gzip 后 247KB。现在除了菜谱列表和登录页，其他页面都在第一次打开时才加载；分类管理对话框也改为打开时才加载，这样拖拽库 `@dnd-kit` 不再进入首屏。React 和路由、React Query 单独打包，应用更新后浏览器仍可使用缓存。首屏加载的是 index 306KB + react 264KB + query 42KB，共 612KB，gzip 后 190KB，不再出现超过 500KB 的警告。用生产构建逐个打开各页面，都能正常加载各自的代码块。）
