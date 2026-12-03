# Phase 0 Research: Git Bash Execution Backend for `bash-instead-of-pwsh`

**Branch**: `feat/041-gitbash-backend` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

## R-001: 宿主执行器复用与移除 `dsh-bash-native`

- **Decision**: 从 `package.json` 与 `pnpm-workspace.yaml` 彻底移除 `dsh-bash-native`，在运行时从宿主 DSH 安装解析 `@deepseek-ai/dsh-bash-local`（`LocalBashExecutor`）与 `@deepseek-ai/dsh-tool-bash`，基于 `LocalBashExecutor` 动态构造子类 `GitBashExecutor`，将命令通过 `this.executeArgv(spec, [bashPath, '-c', spec.command])` 交给用户本机 Git Bash。
- **Rationale**:
  - 实查 `@deepseek-ai/dsh-bash-local`（0.2.2-rc.5）：`LocalBashExecutor` 继承 `ShellExecutor`，依赖 `['subprocess']`，已经完整实现了 `resolve()`（workdir、timeoutMs 封顶、stdoutMaxBytes）、`executeArgv()`（超时 deadline、AbortSignal、stdout/stderr 截断与 spill 落盘、后台进程 `readOutput`/`observed`/`kill`/`done`、`ENV_OVERRIDES` 与受管 `$DSH_*` 环境变量合成）。
  - 宿主 `installAnchors()` 在运行中能同时解析 `@deepseek-ai/dsh-bash-local` 与 `@deepseek-ai/dsh-tool-bash`，且不新增任何 `@deepseek-ai/dsh-*` 静态包依赖，完全符合宪章原则 I 与依赖复用规则（避免在 bundle 中产生第二份宿主实例）。
  - `GitBashExecutor` 不设置 `sandboxMode`（`undefined`），因为本行只在 `danger-full-access`（或无 `sandboxPolicy`）会话下挂载；同时不注入任何额外系统提示词段。
- **Alternatives Considered**:
  - 自实现完整 `ShellExecutor` 与 `ctx.subprocess` 封装：需要重写超时、spill 落盘、后台流增量读取、取消竞态与进程树管理，重复造轮子且容易与宿主 `dsh-tool-bash` 语义偏离。
  - 在 `package.json` 静态声明 `@deepseek-ai/dsh-bash-local` 为 `peerDependencies`：在无 `dsh-bash-local` 的测试或旧版宿主下会成为硬依赖；通过现有 `importFromInstall` 懒加载并降级为 warning 更安全，且与已有 `HOST_BASH_TOOL` 模式一致。

## R-002: 本机 Git Bash 探测、排重与校验

- **Decision**: 按确定顺序探测并验证本机 Git Bash 可执行文件：
  1. 插件配置 `config.bashPath`（非空时为显式指定；若无效直接失败并报告原因，不静默回退到其他路径）。
  2. 环境变量 `DSH_GIT_BASH_PATH`（非空时为显式指定；若无效直接失败并报告原因）。
  3. Windows 注册表 `HKLM\SOFTWARE\GitForWindows` 与 `HKCU\SOFTWARE\GitForWindows` 的 `InstallPath`（以及 `HKLM\SOFTWARE\WOW6432Node\GitForWindows`），拼接 `bin\bash.exe`、`usr\bin\bash.exe`。
  4. `PATH` 中的 `git.exe`：对每个 `...\cmd\git.exe` / `...\mingw64\bin\git.exe` / `...\bin\git.exe` 推导安装根目录的 `bin\bash.exe` 与 `usr\bin\bash.exe`。
  5. 常见安装路径：`%ProgramFiles%\Git\bin\bash.exe`、`%ProgramFiles(x86)%\Git\bin\bash.exe`、`%LocalAppData%\Programs\Git\bin\bash.exe`（及对应 `usr\bin\bash.exe`）。
  - 校验规则：
    - 拒绝 WSL 路径（`Windows\System32\bash.exe`、`Windows\SysWOW64\bash.exe`、`Microsoft\WindowsApps\bash.exe`）与 `dsh-bash-native` 残留 shim 路径。
    - 运行 `<candidate> --version`（`timeout: 10_000`、`windowsHide: true`）：要求退出码 0、输出包含 `GNU bash` 且包含 `msys`（或 `cygwin`/`mingw`）且**不含** `native Windows build without an MSYS runtime`（rubash 标识）。
    - 优先选择 `bin\bash.exe`：实测 `C:\Program Files\Git\bin\bash.exe` 启动时自动把 `/mingw64/bin` 与 `/usr/bin` 置于 `PATH` 前端，而直接启动 `usr\bin\bash.exe` 不会附带 `/mingw64/bin` 与 `/usr/bin`。
- **Rationale**: 实测本机环境显示：`where.exe bash` 会返回 `dsh-bash-native` shim 和 `C:\Windows\System32\bash.exe`（WSL），而注册表 `HKLM\SOFTWARE\GitForWindows\InstallPath` 与 `where.exe git` 均准确指向 `C:\Program Files\Git` 下的真实 Git Bash（`GNU bash, version 5.2.37(1)-release (x86_64-pc-msys)`）。
- **Alternatives Considered**:
  - 直接从 `PATH` 查找 `bash.exe`：在 Windows 上极易命中 WSL 的 `System32\bash.exe` 或遗留 shim，误判风险高。

## R-003: 仅在 `danger-full-access` 下替换与动态模式切换

- **Decision**:
  - 通过宿主 `ctx.get('sandboxPolicy')` 读取每个会话的当前沙箱模式：`sandboxPolicy.resolve({ session: agent.session }).mode`。
  - 判定规则：
    - 当 `sandboxPolicy` 不存在（无沙箱部署）时，允许替换。
    - 当 `sandboxPolicy` 存在且解析出的 `mode === 'danger-full-access'` 时，允许替换。
    - 当 `mode` 为 `read-only` 或 `workspace-write`（或其他非 `danger-full-access` 值）时，不允许替换。
  - 动态同步时机：
    - `agent/created`：宿主 `dsh-permission-presets` 用 `{ prepend: true }` 在此事件最先写入初始 `sandbox/mode`，本行监听在后，可立即读到准确模式并决定是否挂载。
    - 启用时扫描 `host.agents.list()`。
    - `tools/change`：补挂/同步变化。
    - `session/event`（`{ global: true }`）：监听 `event.type === 'sandbox/mode'`，找到对应 `agent.session === session` 的 live agent 并同步——切入 `danger-full-access` 时挂载 Git Bash 并隐藏 `pwsh`，切出 `danger-full-access` 时立即释放挂载并恢复 `pwsh`。
  - 防回归细节：若某会话在挂载 `bash` 期间模式变成非 `danger-full-access`，挂载完成后二次复核模式，若已不再满足则立刻回滚释放。
- **Rationale**:
  - 实测在 Windows 上用宿主 `windows-acl` runner 启动 Git Bash（`read-only`）直接以 `0xC0000142` 崩溃并报错 `couldn't create signal pipe, Win32 error 5`，因为 MSYS2/Cygwin 信号管道不兼容 Low-integrity 受限令牌。
  - 在 `dsh-ptc-runtime-node`、`dsh-tool-executor-ptc` 等官方包中，均通过 `ctx.on('session/event', (session, event) => { if (event.type !== 'sandbox/mode') return; ... }, { global: true })` 响应会话权限模式切换，本插件沿用同一官方契约。
- **Alternatives Considered**:
  - 强制在所有模式下绕过沙箱运行 Git Bash：会打破用户在 `read-only`/`workspace-write` 模式下对文件沙箱的安全预期，用户已明确否决该方案并选择方案 B。

## R-004: 工具描述、报错提示与终端呈现（`parseExitStatus`）兼容性

- **Decision**:
  - **顶层描述 `BASH_DESCRIPTION`**（英文，贴合 DSH 工具风格）：写明：
    - 命令在用户本机的 Windows Git Bash（MSYS2）中以 `bash -c` 执行，每次调用为全新进程，用 `workdir` 代替 `cd`。
    - 不能通过独立 argv 传参（整段命令字符串由 shell 解析），务必正确处理引号、转义与特殊字符。
    - 存在 MSYS 路径解析与自动转换问题：`workdir` 使用原生 Windows 路径（`C:\...`），命令内路径转换会把以 `/` 开头的标志或 POSIX 路径改写为 Git 安装目录路径（如 `/c` → `C:/`、`/api/v1` → `C:/Program Files/Git/api/v1`），含空格路径需加引号；向 Windows 原生程序传递 `/` 开头参数时，可按需在命令前加 `MSYS_NO_PATHCONV=1` 或使用双斜杠 `//`。
    - 保留受管 `$DSH_*` 环境变量、长输出截断落盘与 `description` 参数在前等核心约定。
  - **报错提示追加机制与 `presentBashResult` 兼容**：
    - 查实宿主 `@deepseek-ai/dsh-shell` 的 `parseExitStatus(text)` 正则要求 `[exit code: N]` 或 `[killed by signal: X]` 位于**文本末尾**（`/\n\[exit code: (\d+)\]$/`），Web 终端卡片依赖该正则提取 exit code 徽章！
    - 因此，对于前景非零退出码、信号终止或超时的渲染结果：在原有 `output.render` 产出文本后，若文本末尾带有 `\n[exit code: N]` 或 `\n[killed by signal: X]`，将 Git Bash 提示行插入到该**末尾退出状态标记之前**；否则（如仅超时无退出码）直接追加到末尾。这样既保证模型清楚看到提示，又完全保留 Web 终端卡片的 exit code 徽章解析！
    - 对于基础设施/启动错误（`execute` 抛出错误）：当错误非用户中止（`code !== 'TOOL_ABORTED'` 且 `name !== 'AbortError'` 且 `!exec.signal?.aborted`）时，在错误消息末尾追加 Git Bash 排查提示句（保留原错误 `code`/`cause` 等结构字段，不破坏宿主错误分类）。
    - **触发条件**：
      - 前景 `value.kind === 'foreground'` 且 `(value.timedOut || value.signal !== null || (value.exitCode !== null && value.exitCode !== 0))` 且 `!value.aborted`。
      - 或 `execute` 抛出的非中止异常。
      - `exitCode === 0`（无超时/无信号）与用户中止不追加提示。
    - **提示句原文**：
      `[Note: This command ran in Windows Git Bash (MSYS2). Check whether the error is caused by Git Bash path conversion (e.g. leading '/' rewritten), shell quoting/argv parsing, or Windows/POSIX path differences.]`
  - **重注册保鲜**：宿主 `dsh-tool-bash` 会在 `jobs` 服务上下线时重新注册 `bash` 工具，因此我们在每次 `bash` 工具注册变更后重新包装其 `description`、`output.render` 与 `execute`（使用幂等标记避免重复包装）。
- **Rationale**: 既满足报错消息提醒模型，又避免破坏宿主 `parseExitStatus` 的终端卡片渲染契约。
- **Alternatives Considered**:
  - 把提示句硬拼在 `[exit code: N]` 之后：会导致 `parseExitStatus` 无法匹配结尾正则，Web UI 终端卡片错误地显示 exit code 0 绿色徽章。

## R-005: `slim-tool-schema` 移除顶层描述覆写

- **Decision**:
  - 删除 `src/slim-tool-schema/transform.ts` 中的 `SLIM_BASH_DESCRIPTION`、`SLIM_PWSH_DESCRIPTION` 与 `SLIM_DESCRIPTIONS`。
  - `slimToolDefinition` 只调用 `stripSandboxParameters(tool.parameters)`；若参数未变化（即不含 `sandbox_permissions` / `justification`），返回 `undefined` 不注册影子定义。
  - 保留 `SLIM_TOOL_NAMES`（`['bash', 'pwsh', 'edit', 'write']`）、PTC 跳过逻辑与热卸载恢复逻辑。
  - 更新 `tests/slim-tool-schema.test.ts` 与 `rows/slim-tool-schema/locale/*.json`、`README.md`、`docs/`。
- **Rationale**: 满足用户明确要求，并彻底消除与 `bash-instead-of-pwsh` 自定义 Git Bash 描述的冲突。

## R-006: 文档与文案重写边界

- **Decision**: 遵循宪章原则 III（文档归属）与写作规范（简洁优先、肯定句、只描述当前状态）：
  - `README.md`：全部小节重写为简短、直观的用户视角说明（做什么 + 关键局限/注意事项），删除内部实现细节、模块名、段序、环境变量内部细节等。
  - `locale/zh.json`、`locale/en.json`、`package.json#description`：精简并同步准确的功能列表。
  - `rows/bash-instead-of-pwsh/locale/*.json`、`rows/slim-tool-schema/locale/*.json`：同步反映新行为与局限。
  - `docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md`、`AGENTS.md`：同步机制、风险与测试/文件地图。
  - 全部跟踪文件仅含公网 URL 与仓库内路径（宪章原则 V）。
