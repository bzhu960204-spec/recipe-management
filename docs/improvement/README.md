# Kitchen Ledger 改进评估

> 评估日期：2026-11-28
> 范围：全项目（后端 Spring Boot、前端 React、脚本与文档）
> 前提：个人自用应用，**不考虑安全加固和大规模并发**，重点是好用、稳定、易维护。
> 评估时的状态：后端 `mvn test` 通过；前端 `vitest`（34 个用例）通过，`tsc -b` 无报错。

## 文档索引

| 文档 | 内容 | 用途 |
|---|---|---|
| [01-bugs.md](./01-bugs.md) | 现有 Bug（B1–B8），含复现方式、原因和修复方案 | 阶段一首先处理 |
| [02-usability.md](./02-usability.md) | 功能性与使用性深挖，按一道菜的生命周期分 9 个环节 | 阶段二专项迭代的主文档 |
| [03-code-structure.md](./03-code-structure.md) | 代码结构与可维护性 | 阶段一的结构治理 |
| [04-data-ops.md](./04-data-ops.md) | 数据、备份与运维 | 阶段一的备份恢复 |
| [05-roadmap.md](./05-roadmap.md) | 三阶段路线图与进度勾选（**阶段一、二、三已完成**，附实施记录） | 日常跟踪 |
| `designs/` | 单项详细设计：[backup-restore](./designs/backup-restore.md)（已实现）、[cook-mode-v2](./designs/cook-mode-v2.md)（已实施）、[recipe-detail-v2](./designs/recipe-detail-v2.md)（已实施）、[import-workflow](./designs/import-workflow.md)（已实施）、[cooking-log](./designs/cooking-log.md)（已实施）、[discovery](./designs/discovery.md)（已实施）；阶段三：[shopping-list](./designs/shopping-list.md)（已实施）、[meal-plan](./designs/meal-plan.md)（已实施）、[llm-extraction](./designs/llm-extraction.md)（已实施，待用真实模型确认）、[nutrition](./designs/nutrition.md)（已实施，待用真实模型确认估算质量）；后续：[youtube-subtitles](./designs/youtube-subtitles.md)（已实施）、[cooking-stats](./designs/cooking-stats.md)（已实施）、[spring-boot-4](./designs/spring-boot-4.md)（已实施） | 动手实现前编写，确认后再实施 |

## 约定

**优先级**

| 标记 | 含义 |
|---|---|
| **P0** | 必修：影响正确性或数据完整性 |
| **P1** | 高价值：日常使用中明显能感受到 |
| **P2** | 值得做：提升体验或可维护性 |
| **P3** | 锦上添花 |

**编号**：Bug 用 `B<n>`，使用性条目用 `U<环节>.<n>`（例如 `U6.1`），代码结构用 `C<n>`，数据运维用 `D<n>`。路线图和设计文档都按编号引用这些条目。

**更新方式**：某一项完成后，在 [05-roadmap.md](./05-roadmap.md) 里勾选；如果做法和文档里的建议不同，在原条目后面补一行"实际做法"。
