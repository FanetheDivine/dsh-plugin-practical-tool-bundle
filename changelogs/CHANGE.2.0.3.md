# Changelog

## [2.0.3] - 2026-12-01

## Unreleased

- 简洁模式预设（`preset-lite`）：将 `codex-behavior` 精简为两段静态英文（简洁行动更新、证据闭环与止损收敛），并为 `tool-fs` 设置 `readLimit: 300`。
- 新增独立可开关功能行「精简工具 Schema」（`slim-tool-schema`）：在原生工具模式会话中始终移除 `bash`/`pwsh`/`edit`/`write` 的 `sandbox_permissions` 与 `justification` 参数，精简 `bash`/`pwsh` 顶层描述，跳过 PTC 会话并支持热停用恢复。
- 重构「官方功能开关」（`official-features`）：改为直接写入当前 profile 的 `cordis.patch.yml`，只管理 6 项经实测安全的直接引入 DSH 宿主行功能（含 `workspace-dependencies` 条件行保护），停用不回滚；配置页展示每项变更内容、范围说明、受管行状态与已禁用行汇总，并清理冗余存储依赖。
