# Changelog

## [2.0.37] - 2026-12-26

## Unreleased

### Changed

- 宿主依赖升级：对齐 `@deepseek-ai/dsh-*` 至 `0.4.0-alpha.2`、配套 `cordis`/`schemastery` 至 `alpha.4`，移除不再使用的 `@deepseek-ai/dsh-home-paths` 并同步更新 `minimumReleaseAgeExclude`
- `session-sweeper`：改用宿主 `workspaceRegistry.deleteSession` 直接永久删除未置顶与已归档会话（前置 `workspace/session-activity` 检查跳过运行中会话），移除先归档流程与手工目录删除，并更新面板文案与占位占用提示

### Fixed

- `sidebar-file-tools`：适配 DSH `0.4.0-alpha.2` 的 `WorkspaceFileScope.roots` 接口提取本地 `rootDir` 作为工作区根目录，恢复相对路径读写、`/ops/resolve` 归属判定与根目录防删防重命名保护，并屏蔽带 `hostId` 的远程 `exec-host` 文件树本地菜单
- `tests/client-editor-comment.test.ts`：在 `ensureSyntaxTree` 解析后显式同步一次 `EditorState` 事务，消除并发测试下的语法树竞态
