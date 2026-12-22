# Research: Windows Git Bash UTF-8 环境变量注入

## Repository Findings

- **Host terminal spawn path (`@deepseek-ai/dsh-api-terminal-controller` & `@deepseek-ai/dsh-subprocess-local`)**:
  - `TerminalController.userLaunch` and `agentLaunch` build `SubprocessTerminalSpawnSpec` (`argv`, `cwd`, `cols`, `rows`, `env`) and call `this.execution(agent).subprocess.spawnTerminal(...)`.
  - `LocalSubprocessRuntime.spawnTerminal` builds `env` via `targetEnvironment(spec)` -> `childEnv(spec.env)` -> `scrubbedParentEnv()`. On Windows, `childEnv` merges `extra` keys **case-insensitively** (`key.toUpperCase() === normalized`).
  - Neither `TerminalController` nor `LocalSubprocessRuntime` sets `LANG` when `process.env` omits it.
- **Agent `bash` tool spawn path (`src/bash-instead-of-pwsh/executor.ts` & `@deepseek-ai/dsh-bash-local`)**:
  - `createGitBashExecutor` subclasses `LocalBashExecutor` and executes `[bashPath, '-c', spec.command]` via `this.executeArgv(spec, ...)`.
  - `LocalBashExecutor.spawnSpec` constructs `env: { ...ENV_OVERRIDES, ...spec.env, ...spec.dshEnv }`, where `ENV_OVERRIDES` only sets `{ NO_COLOR: '1', TERM: 'dumb', PAGER: 'cat', GIT_PAGER: 'cat' }` and does not set `LANG`.
- **Empirical `node-pty` verification on Windows (`bash.exe -i`)**:
  - Without `LANG` (C-locale byte mode), pasting `"你好世界"` followed by `Backspace` emits `\b\b\x1b[K\x1b[1C`, requiring two backspaces per CJK character and drifting the cursor column.
  - With `LANG=C.UTF-8` (via spawn `env` or `~/.bashrc`), `readline` switches to UTF-8 multibyte mode: each `Backspace` deletes one full CJK character cleanly (`\x1b[4;9H\x1b[K` → `7` → `5` → `3`) and stops at `$ ` without erasing the prompt.
- **Host plugin registration & hot-disable pattern**:
  - `src/sidebar-file-tools/index.ts` owns sidebar terminal enhancement (`src/client/sidebar-file-tools/terminal-shortcuts.ts`) and uses Cordis `ctx.inject` + `ctx.effect` so disabling the `sidebar-file-tools` row tears down hooks cleanly.
  - `src/bash-instead-of-pwsh/index.ts` owns Windows Git Bash replacement for the Agent `bash` tool under `agent-optimization`.
  - `src/client/sidebar-file-tools/host-shortcut-bridge.ts` provides the reference pattern for safely wrapping a host service method (`patched` identity check before restoring on dispose, defensive handling of non-writable descriptors).
- **Constitution constraints (`.specify/constitution.md`)**:
  - Principle II: pure Node unit tests for env resolution and bridge wrap/restore logic (no machine probing in unit tests), plus isolated real-device verification (`dsh-0.3.0-rc.2`) for host terminal behavior.
  - Principle III: update `README.md`, `rows/*/locale/{zh,en}.json`, `docs/how-it-works.md`, `docs/development.md`, `docs/known-risks.md`, and `CHANGELOG.md`.
  - Principle V: no local absolute paths in git-tracked files.

## Technical Decisions

### Decision 1: 通过包装 `ctx.subprocess.spawnTerminal` 与扩展 `GitBashExecutor.execute` 双入口注入

- **Decision**: 在宿主平面由 `sidebar-file-tools` 通过 `ctx.inject(['subprocess'], ...)` + `ctx.effect` 包装 `ctx.subprocess.spawnTerminal`；同时在 `bash-instead-of-pwsh` 的 `GitBashExecutor.execute` 中合并 `LANG=C.UTF-8`。
- **Rationale**:
  - 侧栏终端由 `dsh-api-terminal-controller` 直接调用 `agent.ctx.get('subprocess').spawnTerminal` 启动，包装 `spawnTerminal` 是宿主唯一无需改写宿主源码的集中注入点，且 `ctx.effect` 支持热停用一键还原。
  - `GitBashExecutor.execute` 执行 Agent `bash -c` 时使用 `ctx.subprocess.spawn` 而非 `spawnTerminal`，因此单独合并 `spec.env` 可同时保证两条功能行独立开启时均生效。
- **Alternatives considered**:
  - 仅在用户选择 `bash.exe` 时注入：当 DSH 默认终端为 `cmd.exe` 或 PowerShell 而用户在其中运行 `bash -i` 时会失效；Windows 下 `cmd.exe` 与 PowerShell 忽略 POSIX `LANG`，在 `spawnTerminal` 统一补全可兼顾两种打开方式。
  - 改写用户本机 `~/.bashrc`：违背插件只声明与运行期不触碰用户全局配置文件的边界。

### Decision 2: 大小写无关区域检测与墓碑尊重规则

- **Decision**: `resolveGitBashUtf8Env` 在 `platform === 'win32'` 时按小写化键名检查 `explicitEnv`、`dshEnv` 与 `baseEnv` 中的 `LANG`、`LC_ALL`、`LC_CTYPE`：
  1. 仅当非 Windows 时原样返回 `explicitEnv`。
  2. 若 `explicitEnv` 显式包含 `LANG`（哪怕值为 `undefined` 墓碑），或 `explicitEnv`/`dshEnv`/`baseEnv` 任一包含非空 `LC_ALL`、`LC_CTYPE`，或非 `C`/`POSIX` 的 `LANG`，均原样返回 `explicitEnv`。
  3. 否则返回新对象 `{ ...explicitEnv, LANG: 'C.UTF-8' }`。
- **Rationale**: 既匹配 `dsh-subprocess-local` `childEnv` 的大小写无关覆盖与 `undefined` 墓碑语义，又能把无设置或继承 `LANG=C`/`LANG=POSIX` 提升为 `C.UTF-8`。
- **Alternatives considered**: 仅判断 `explicitEnv.LANG === undefined`；在 Windows 环境下会漏掉大小写变体（如 `lang`）或继承 `LANG=C` 的情形。

