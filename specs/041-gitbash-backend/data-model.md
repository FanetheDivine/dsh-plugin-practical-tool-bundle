# Data Model: Git Bash Execution Backend for `bash-instead-of-pwsh`

**Branch**: `feat/041-gitbash-backend` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

## Entities

### 1. `GitBashConfig` (Plugin Config)

`bash-instead-of-pwsh` 行的可选配置。

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `bashPath` | `string` | No | 用户显式指定的本机 Git Bash 可执行文件路径；非空时跳过自动发现，校验失败直接告警并保持 `pwsh`。 |

### 2. `GitBashProbe` (Local Git Bash Discovery Verdict)

探测用户电脑本机 Git Bash 的结果。

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `ready` | `boolean` | Yes | 是否找到并通过校验的真实 Git Bash。 |
| `bashPath` | `string` | No | 命中的可执行文件绝对路径（显式指定失败时也携带以便告警排查）。 |
| `source` | `'config' \| 'env' \| 'registry' \| 'path-git' \| 'common-path'` | No | 命中的发现来源。 |
| `version` | `string` | No | `--version` 首行版本信息（就绪时提供）。 |
| `reason` | `string` | No | 不可用时的可读失败原因（非就绪时非空）。 |

**Validation Rules**:
- 仅在 `platform === 'win32'` 时执行探测。
- 候选路径必须是存在的普通文件。
- 排除已知非 Git Bash 路径（`Windows\System32\bash.exe`、`Windows\SysWOW64\bash.exe`、`Microsoft\WindowsApps\bash.exe`、`dsh-bash-native` shim）。
- 执行 `<path> --version` 退出码为 `0`，输出包含 `GNU bash` 且包含 MSYS/Cygwin/MinGW 特征且不包含 rubash 特征（`native Windows build without an MSYS runtime`）。

### 3. `SandboxMode` & Session Eligibility Gate

会话是否允许替换的判定输入与规则。

| Input | Type | Rule |
| --- | --- | --- |
| `platform` | `NodeJS.Platform` | 必须为 `'win32'` |
| `gitBashReady` | `boolean` | `GitBashProbe.ready === true` |
| `sandboxMode` | `'read-only' \| 'workspace-write' \| 'danger-full-access' \| undefined` | 仅当 `sandboxMode === undefined`（无沙箱服务）或 `sandboxMode === 'danger-full-access'` 时允许替换 |
| `hasVisiblePwsh` | `boolean` | `agent.ctx.tools.get('pwsh', agent) !== undefined`（或当前会话已由本行持有替换状态） |

**State Transitions (Per Session)**:

```text
[Unmounted / Host pwsh]
   │  (agent/created, startup sweep, tools/change, or session/event sandbox/mode -> danger-full-access)
   │  Condition: win32 && gitBashReady && eligibleSandboxMode && visiblePwsh
   ▼
[Mounted / Git Bash `bash` + hidden `pwsh`]
   │  (session/event sandbox/mode -> read-only | workspace-write, agent/disposed, or plugin disable)
   ▼
[Unmounted / Host pwsh restored]
```

### 4. `BashErrorHintResult` (Tool Rendering & Error Decoration)

包装 `dsh-tool-bash` 注册的 `bash` 工具定义时的输出修饰模型。

| Case | Condition | Output Transformation |
| --- | --- | --- |
| Foreground failure | `kind === 'foreground'` 且 `!aborted` 且 (`timedOut` 或 `signal !== null` 或 (`exitCode !== null && exitCode !== 0`)) | 在末尾退出标记（`\n[exit code: N]` / `\n[killed by signal: X]`）之前插入 `GIT_BASH_ERROR_HINT`；若无退出标记则追加在末尾。 |
| Foreground success | `kind === 'foreground'` 且 `!timedOut` 且 `signal === null` 且 `exitCode === 0` | 原样返回，不追加提示。 |
| Foreground aborted / Background / Promoted | `aborted === true` 或 `kind === 'background'` 或 `kind === 'promoted'` | 原样返回，不追加提示。 |
| Infrastructure / Spawn error | `execute()` 抛出错误且非用户中止（`code !== 'TOOL_ABORTED'`, `name !== 'AbortError'`, `!signal.aborted`） | 在错误消息末尾追加 `\n${GIT_BASH_ERROR_HINT}`，保留原错误属性与堆栈。 |

### 5. `SlimToolTransform` (Updated `slim-tool-schema`)

| Target Tool | `parameters` | `description` |
| --- | --- | --- |
| `bash`, `pwsh`, `edit`, `write` | 移除 `properties.sandbox_permissions`、`properties.justification` 与 `required` 中的同名项 | 保持原样不修改 |
| 其他工具 | 不修改（返回 `undefined`） | 不修改 |
