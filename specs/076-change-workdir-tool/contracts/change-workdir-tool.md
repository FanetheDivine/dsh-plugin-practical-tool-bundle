# Contract: `change_workdir` 工具与配置面板契约

**Feature**: `feat/076-change-workdir-tool` | **Date**: 2026-12-18

## 1. `change_workdir` 工具定义契约

```ts
{
  name: 'change_workdir',
  description:
    "Change the session's current working directory to the workspace root or one of its subdirectories. " +
    'Existing shells and running processes keep their own directories.',
  parameters: {
    path: {
      type: 'string',
      description:
        'Absolute path or path relative to the current working directory. ' +
        'Forward slashes and backslashes are both accepted. ' +
        'Must resolve to the workspace root or one of its subdirectories. ' +
        'Omit to return to the workspace root.',
    },
  },
  output: {
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        message: {
          type: 'string',
          description:
            '"Working directory changed" when set to a subdirectory, or "Working directory reset to workspace root" when set to the workspace root.',
        },
        cwd: {
          type: 'string',
          description: 'Current absolute working directory.',
        },
        workspace: {
          type: 'string',
          description: 'Workspace root absolute directory.',
        },
      },
      required: ['message', 'cwd', 'workspace'],
    },
    render: (_args, value) => [{ type: 'text', text: value.message }],
  },
}
```

### 错误语义

| 条件 | 抛出/返回错误 | 说明 |
| --- | --- | --- |
| `exec.agent` 缺失 | `ToolContextUnavailableError` (`TOOL_CONTEXT_UNAVAILABLE`) | 工具需要归属 Agent 会话 |
| `workingDirectory` 服务不可用 | `ToolContextUnavailableError` (`TOOL_CONTEXT_UNAVAILABLE`) | 宿主工作目录服务未挂载 |
| `path` 非字符串（非 `undefined`）或含 `\0` | `ToolArgsError` (`INVALID_ARGS`) | 参数格式非法 |
| 目标路径逃逸工作区（`../`、工作区外绝对路径或外指符号链接） | `ToolArgsError` (`INVALID_ARGS`) | 消息为 `The workspace root is <workspaceRoot>. New working directory must be the workspace root or a subdirectory within it.` |
| 目标路径不存在或非目录 | 透传 `WorkingDirectoryError`（`WORKING_DIRECTORY_NOT_FOUND` / `WORKING_DIRECTORY_UNAVAILABLE`）或等价编码错误 | 消息为 `The workspace root is <workspaceRoot>. New working directory must be an existing directory within the workspace root.`，保持原工作目录不变 |

## 2. `bash` 与 `pwsh` 裁剪契约（`changeWorkdir: true`）

- **参数移除**：`parameters.properties` 与 `parameters.required` 中删除 `workdir`。
- **描述清理**：
  - 移除 `; pass \`workdir\` instead of using \`cd\``（覆盖 `dsh-tool-bash`、`dsh-tool-pwsh` 与 `src/bash-instead-of-pwsh/description.ts` 的 `BASH_DESCRIPTION`）。
  - 清理 `BASH_DESCRIPTION` 中 `` `workdir` takes a native Windows path (`C:\...`), while `` 一句的前半段引导，保留后续 MSYS2 路径转换与引用注意事项。
- **执行与呈现入参剥离**：调用 `execute(args, exec)` 与 `presentCall(args)` 前移除 `args.workdir`。

## 3. `official-features` HTTP 路由契约变更

- **保留**：
  - `GET / POST /api/dsh-practical-tools/official-features`
  - `GET / POST /api/dsh-practical-tools/compaction-config`
- **移除**：
  - `GET / POST /api/dsh-practical-tools/worktree-config`（不再注册）
