# Data Model: change_workdir 后侧边栏保持显示隐藏文件

## Entities

### KnownWorkspacePaths（已知工作区目录集合）

由 `collectKnownCwds(ctx)` 从宿主状态聚合得到的去重目录列表，用于驱动 `hidden-files.ts` 为未手动关闭的目录开启 `showHidden`。

| 来源 | 读取路径 | 说明 |
| --- | --- | --- |
| 工作区服务快照 | `workspaces.list?.getSnapshot?.() ?? workspaces.getSnapshot?.()` | 读取 `items`、`workspaces`、`byId` 或数组元素中的 `cwd`、`path`、`root`、`directory` |
| 会话列表快照条目 | `sessions.list?.getSnapshot?.()` 的 `items` 与 `byId` | 读取上述基础目录字段以及条目内 `projectionValues.workingDirectory` |
| 会话列表投影映射 | `sessions.list?.getSnapshot?.().projectionsBySession` | 读取每个会话 `values.workingDirectory` |
| 实时会话绑定 | `sessions.binding(sessionId)` | 通过 `readSessionDirectory(sessions, sessionId)` 读取实时 `workingDirectory` 投影 |

### Validation & Deduplication Rules

- 仅接受非空且去除首尾空白后长度大于 0 的字符串。
- 使用 `workspaceKey(cwd)` 作为去重键，同一规范化路径仅保留首个有效条目。
- 过滤无效条目与空串后按插入顺序输出只读字符串数组。

### State Transitions

1. **初始进入工作区**: `sessions.list` 含初始 `cwd`，`collectKnownCwds` 返回 `[workspaceRoot]`，未在 `MANUAL_HIDDEN_OFF_KEY` 记录时调用 `setShowHidden(workspaceRoot, true)`。
2. **调用 `change_workdir`**: 宿主更新 `workingDirectory` 投影并触发 `sessions.list` 订阅；`collectKnownCwds` 返回 `[workspaceRoot, subDir]`，未在 `MANUAL_HIDDEN_OFF_KEY` 记录时调用 `setShowHidden(subDir, true)`。
3. **手动关闭单个目录**: 用户点击 `[data-files-show-hidden]` 将当前目录的 `workspaceKey` 写入 `MANUAL_HIDDEN_OFF_KEY`；后续同步跳过该目录，其他目录继续自动开启。
