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
