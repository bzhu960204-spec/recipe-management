# 04 · 数据与运维

[← 返回索引](./README.md)

| # | 优先级 | 问题 | 建议 |
|---|---|---|---|
| D1 | P1 | **没有完整的备份和恢复**：现在的 JSON 导出（`recipeExport.ts`）主动去掉了上传的图片，换机器后图片就丢了 | 设置页加"一键备份"，打包 zip（H2 `SCRIPT` 导出的 SQL，或应用自己的 JSON 格式，加上 `uploads/`），并支持对应的恢复；可选启动时自动备份并保留最近 N 份；显示上次备份时间。适合单独写一份 `designs/backup-restore.md`。 |
| D2 | P2 | H2 跨大版本升级时文件格式不兼容 | 升级依赖前必须先导出数据。要写进 README；如果 D1 选用 SQL 导出，可以直接用来迁移。<br>**实际做法**（2026-11-28，[spring-boot-4](./designs/spring-boot-4.md)）：从 2.3.232 升到 2.5.252 时，实测新版可以直接打开旧库，旧版也能打开新版写过的库，所以不需要导出再导入。README 新增"Upgrading to Spring Boot 4"一节：升级前先下载备份并复制 `backend\data` 目录，并写明回退方法。 |
| D3 | P2 | 删除菜谱会立即物理删除 | 软删除（`deleted_at`）加回收站（保留 30 天后清理），和 U9.1 的"撤销"配合。 |
| D4 | P2 | **停止脚本被 PowerShell 执行策略拦截**：`start-*` 和 `build-prod` 都有带 `-ExecutionPolicy Bypass` 的 `.cmd` 入口，但 `stop-dev.ps1` 和 `stop-prod.ps1` 没有对应的 `.cmd`，而 README 让用户直接运行 `.\stop-dev.ps1`，在默认执行策略下会被拦截 | 补上 `stop-dev.cmd` 和 `stop-prod.cmd`，并同步更新 README。 |
| D5 | P3 | README 信息不足 | 补充导入 JSON 格式说明、模板功能用法、数据目录迁移方法和备份恢复步骤。 |
