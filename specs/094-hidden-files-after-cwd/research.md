# Research: change_workdir 后侧边栏保持显示隐藏文件

## Repository Findings

- `src/client/sidebar-file-tools/hidden-files.ts` 通过 `ctx.slots.entries('sidebar.right.pane.tab')` 获取宿主 `setSearchPreferences`，为 `getKnownCwds()` 返回的目录开启 `showHidden: true`，并依据 `dsh.practical-tools.sft.manual-hidden-off.v1` 跳过用户手动关闭的目录。
- `src/client/sidebar-file-tools/index.tsx` 的 `collectKnownCwds(ctx)` 当前仅遍历 `workspaces` 与 `sessions.list` 中的 `items`、`workspaces` 与 `byId` 对象，并只读取 `cwd`、`path`、`root`、`directory` 四个字段。
- 宿主 `@deepseek-ai/dsh-client-ui-sidebar-files` 按 `selectSessionDirectory(sessions, sessionId)` 解析当前文件树目录，并按 `workspaceKey(cwd)` 分开存储与读取各目录的搜索偏好，未设置的目录默认 `showHidden` 为 `false`。
- 宿主 `@deepseek-ai/dsh-api-session-controller` 中，`byId.<sessionId>.cwd` 保留会话初始目录；调用 `change_workdir` 后，当前目录更新在 `workingDirectory` 投影中，包括列表快照的 `projectionsBySession.<sessionId>.values.workingDirectory`、`byId.<sessionId>.projectionValues.workingDirectory` 以及会话绑定 `sessions.binding(sessionId).session.projections.faceOf('workingDirectory')`，同时 `sessions.list` 触发订阅通知。
- `src/client/sidebar-file-tools/session-cwd.ts` 已封装与宿主同口径的 `selectSessionDirectory` 与 `readSessionDirectory` 读取逻辑。
- `tests/client-sidebar-file-tools.test.ts` 已包含 `hidden-files.ts` 的 `workspaceKey`、手动关闭记忆与偏好桥接单元测试。
- `.specify/constitution.md` 原则 II 要求纯逻辑函数具备纯 Node 单元测试，涉及前端 UI、DOM 与宿主装载时须完成隔离实机验证；原则 IV 要求交付前通过 `pnpm format && pnpm run full-check`；原则 V 要求仓库文件仅包含公网 URL 与仓库内路径。

## Technical Decisions

*在 `/speckit-plan` 阶段补充技术方案与边界决策。*
