# 设计：备份与恢复（D1）

[← 返回索引](../README.md) · 对应条目：[D1](../04-data-ops.md)

## 目标

- 一个文件就能完整保存全部数据，**包括上传的图片**，换机器或重装后可以原样恢复。
- 不需要人工操作也会定期自动备份，误删或误改后可以回退。
- 恢复本身也不能造成数据丢失：恢复前自动留一份当前数据的备份。

不在本期范围：增量备份、云端同步、按单道菜恢复。

## 备份文件格式

文件名：`<类型>-<yyyyMMdd-HHmmss>.zip`，类型分为 `auto`（自动）、`manual`（手动）和 `pre-restore`（恢复前的安全备份）。

```
manifest.json      {"format": "kitchen-ledger/backup", "version": 1, "createdAt": "...", "schemaVersion": "9", "imageCount": 42}
database.sql       H2 SCRIPT 导出的完整数据库（表结构、数据，以及 flyway_schema_history）
uploads/ab/<32 位 hex>.jpg ...   与 data/uploads 的目录结构一致
```

选用 H2 `SCRIPT` 而不是直接复制 `.mv.db` 文件，原因有两个：

1. 可以在应用运行时导出，并且数据一致，不需要停机。
2. 导出的是纯 SQL，跨 H2 版本也能导入（见 [D2](../04-data-ops.md)：升级 H2 前先备份，升级后再恢复）。

## 存放位置与保留策略

- 目录：`kitchen-ledger.backup.dir`，默认 `./data/backups`（和数据库在同一个 `data/` 目录下，已被 `.gitignore` 忽略）。
- **自动备份**：启动时检查一次，之后每小时检查一次；如果最新一份自动备份已经超过 `auto-interval-hours`（默认 24 小时），就新建一份。
- **保留**：只清理 `auto-*`，保留最新的 `keep` 份（默认 7 份）。`manual-*` 和 `pre-restore-*` 不会自动删除，需要在界面上手动删除。

> 注意：备份和数据库在同一块磁盘上，只能防误操作，防不了硬盘损坏。重要数据请定期在设置页下载一份，另外存放。

## 接口（仅管理员）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/backups` | 列出服务器上的备份（文件名、类型、大小、时间） |
| POST | `/api/admin/backups` | 立即创建一份手动备份 |
| GET | `/api/admin/backups/{name}` | 下载指定备份 |
| DELETE | `/api/admin/backups/{name}` | 删除指定备份 |
| POST | `/api/admin/backups/{name}/restore` | 用服务器上的某份备份恢复 |
| POST | `/api/admin/backups/restore` | 上传 zip 文件并恢复（multipart，字段名 `file`） |

`{name}` 必须完全匹配 `(auto|manual|pre-restore)-\d{8}-\d{6}(-\d+)?\.zip`（同一秒内生成多份时追加 `-2`、`-3` 等后缀），防止路径穿越。

## 恢复流程

1. **校验**：解压到临时目录，要求 `manifest.json` 的 `format` 正确，并且存在 `database.sql`；`uploads/` 下的条目必须符合图片 key 的格式，其他条目一律忽略（同时防止 zip-slip 路径穿越）。
2. **安全备份**：生成一份 `pre-restore-*`。
3. **数据库**：在同一个连接上执行 `DROP ALL OBJECTS`，再执行 `RUNSCRIPT FROM <database.sql>`。
4. **升级表结构**：执行 `flyway.migrate()`。用旧版本的备份恢复时，会自动补上后续的迁移。
5. **图片**：清空 `data/uploads`，再把备份里的图片复制进去。
6. **前端**：恢复完成后，前端清除登录状态并跳转到登录页，因为用户 id 可能已经变化。

失败处理：第 1 步失败时不会改动任何数据。第 3 步及之后失败时，返回错误并提示使用第 2 步生成的 `pre-restore-*` 备份恢复。

## 界面

设置页新增"Backup & restore"区块（仅管理员可见）：

- "Download backup"：创建并下载一份手动备份。
- 服务器备份列表：显示时间、类型和大小，每条可以下载、恢复、删除。
- "Restore from file…"：选择 zip 文件，二次确认后恢复。
- 显示最近一次自动备份的时间。

## 与现有 JSON 导出的关系

现有的菜谱 JSON 导出（`recipeExport.ts`）继续保留，用途是**分享和迁移部分菜谱**，不带图片，可以导入到任何账号。本功能负责**整库备份**。两者互不替代。
