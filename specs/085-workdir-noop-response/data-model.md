# Data Model: change_workdir 无变化提示

**Feature**: `fix/085-workdir-noop-response` | **Date**: 2026-12-21

## 1. 路径解析结果

`ResolvedWorkspaceTarget` 扩展现有结构：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `targetPath` | `string` | 解析后的目标目录规范绝对路径 |
| `workspacePath` | `string` | 会话初始工作区根目录规范绝对路径 |
| `currentPath` | `string` | 调用前会话当前工作目录规范绝对路径；无效或越界时回退为 `workspacePath` |

所有字段均在进入解析前已通过真实路径规范化。

## 2. 工具返回载荷

`ChangeWorkdirResult` 字段保持不变：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `message` | `string` | 模型可见的结果提示 |
| `cwd` | `string` | `workingDirectory.set()` 返回的当前目录 |
| `workspace` | `string` | 工作区根目录规范绝对路径 |

## 3. 消息选择规则

| 条件 | 返回消息 |
| --- | --- |
| `targetPath === currentPath` | `You are still in <cwd>. The workspace root is <workspace>.` |
| 目标与当前目录不同且 `targetPath === workspacePath` | `Working directory reset to workspace root` |
| 目标与当前目录不同且目标为子目录 | `Working directory changed` |

## 4. 状态与副作用

- 无变化调用仍调用 `workingDirectory.set()`，由宿主保持当前目录并跳过重复事件与通知。
- 所有错误分支在调用 `workingDirectory.set()` 之前抛出，目录状态不变。
- `render` 继续返回 `message` 文本。
