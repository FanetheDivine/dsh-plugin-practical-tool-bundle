# Data Model: Windows Git Bash UTF-8 环境变量注入

## Entities

### `GitBashEnvMap`

环境变量键值映射类型：

- 类型：`Readonly<Record<string, string | undefined>>`
- 约束：Windows 平台上键名比较按 `key.toUpperCase()` 大小写无关匹配；值为 `undefined` 在 `explicitEnv` 中视为显式墓碑，表示调用方要求清除该变量。

### `GitBashUtf8EnvInput`

纯函数 `resolveGitBashUtf8Env` 的输入快照：

| Field | Type | Description |
| --- | --- | --- |
| `platform` | `NodeJS.Platform` | 目标执行平台；仅 `'win32'` 执行补全 |
| `explicitEnv` | `GitBashEnvMap \| undefined` | 调用方显式传入的 `spec.env` |
| `dshEnv` | `GitBashEnvMap \| undefined` | 受管 `$DSH_*` 环境叠加层（仅 `GitBashExecutor` 存在） |
| `baseEnv` | `GitBashEnvMap \| undefined` | 父进程环境（默认 `process.env`，测试注入） |

### `TerminalSubprocessLike` & `TerminalUtf8Bridge`

`installTerminalUtf8Bridge(subprocess, options?)` 操作的宿主服务最小契约与句柄：

- `TerminalSubprocessLike.spawnTerminal(spec)`: 接受含 `env?: Record<string, string | undefined>` 的启动规格。
- `TerminalUtf8Bridge`:
  - 安装时保存 `original = subprocess.spawnTerminal`，通过 `Object.defineProperty` 或直接赋值替换为 `patched`（若属性不可写且不可配置则静默跳过并返回空清理函数）。
  - 每次 `patched(spec)` 调用仅当 `platform === 'win32'` 时用 `resolveGitBashUtf8Env` 计算 `nextEnv`，当结果与 `spec.env` 引用不同时构造 `{ ...spec, env: nextEnv }` 透传给 `original.call(subprocess, ...)`。
  - `dispose()` 幂等执行：仅当 `subprocess.spawnTerminal === patched` 时恢复为 `original`；若已被宿主或第三方再次覆盖则保持现状，避免破坏链式包装。
