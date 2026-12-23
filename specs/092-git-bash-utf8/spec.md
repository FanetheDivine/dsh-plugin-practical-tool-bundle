# Feature Specification: Windows Git Bash UTF-8 环境变量注入

**Feature Branch**: `feat/092-git-bash-utf8`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "由插件在拉起 Git Bash 时统一注入 LANG=C.UTF-8，解决 Windows 下未手动配置 ~/.bashrc 时 Git Bash 粘贴中文乱码、退格异常与路径转义问题"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 侧栏终端打开 Git Bash 自动启用 UTF-8 中文编辑 (Priority: P1)

Windows 用户未修改本机 `~/.bashrc` 时，在 DSH 右侧栏终端打开 Git Bash（直接选择 `bash` 或在默认终端内执行 `bash -i`），粘贴中文并按 `Backspace` 或在行内移动光标时，无需手工配置即可一次完整删除单个汉字且不发生光标错位或乱码。

**Why this priority**: 右侧栏终端是用户交互粘贴中文最高频的场景，不注入 `LANG=C.UTF-8` 时即便前端有 `$ ` 保护，Git Bash 自身的 `readline` 仍按单字节删除并造成残字与光标漂移。

**Independent Test**: `[Unit: Function I/O]` 测试环境变量补全纯函数与 `subprocess.spawnTerminal` 桥接的拦截/还原/幂等逻辑；`[Real-Device: DSH]` 在无 `~/.bashrc` 的隔离 DSH `0.3.0-rc.2` 宿主侧栏终端运行 `bash -i`，验证 `echo $LANG` 为 `C.UTF-8` 且粘贴 `你好世界` 后按 4 次 `Backspace` 逐字清空。

**Acceptance Scenarios**:

1. **Given** Windows 宿主环境与用户会话均未设置 `LANG`、`LC_ALL`、`LC_CTYPE` 且未创建 `~/.bashrc`，**When** `sidebar-file-tools` 行启用并在侧栏终端拉起子进程，**Then** 传入终端的环境变量自动包含 `LANG=C.UTF-8`，交互式 Git Bash 中 `echo "$LANG"` 输出 `C.UTF-8`。
2. **Given** 侧栏 Git Bash 终端因自动注入而处于 `C.UTF-8` 区域设置下，**When** 用户粘贴 `你好世界` 后连续按 4 次 `Backspace`，**Then** 每次退格删除完整 1 个汉字、不产生残缺字符或光标漂移，且第 5 次退格不擦除 `$ `。
3. **Given** 宿主环境或调用方显式指定了 `LANG=zh_CN.UTF-8`、`LC_ALL` 或 `LC_CTYPE`，**When** 侧栏终端拉起子进程，**Then** 插件保留已有区域设置且不覆盖用户的显式配置。
4. **Given** 用户停用 `sidebar-file-tools` 功能行，**When** 停用生效后再次创建侧栏终端，**Then** `ctx.subprocess.spawnTerminal` 还原为宿主原始实现，不再注入 `LANG=C.UTF-8`。

---

### User Story 2 - Agent `bash` 工具拉起 Git Bash 自动启用 UTF-8 (Priority: P2)

在 Windows `danger-full-access` 会话启用 `pwsh 替换为 bash` 时，Agent 通过 `bash` 工具执行包含中文路径或非 ASCII 文件名的命令（如 `ls`、`git status`、`echo`），命令进程继承 `LANG=C.UTF-8`，直接输出 UTF-8 字符而非八进制转义序列。

**Why this priority**: Agent 在 Windows 上用 Git Bash 执行 `ls`、文件检查或 Git 命令时，缺少 UTF-8 `LANG` 会导致中文文件名被转义为 `\344\275\240...`，影响模型读取工具输出。

**Independent Test**: `[Unit: Function I/O]` 验证 `GitBashExecutor.execute` 对 `spec.env` 的合并逻辑（补全 `LANG=C.UTF-8`、尊重 `spec.env`/`spec.dshEnv`/宿主的大小写无关覆盖）；`[Real-Device: DSH]` 在隔离 DSH `0.3.0-rc.2` 会话中验证注入的 `bash` 执行环境生效。

**Acceptance Scenarios**:

1. **Given** Windows 完全权限会话已启用 `bash-instead-of-pwsh` 且环境未设置 `LANG`/`LC_ALL`/`LC_CTYPE`，**When** Agent 通过 `bash` 工具执行命令，**Then** 传给执行器的 `spec.env` 包含 `LANG=C.UTF-8`。
2. **Given** 调用方 `spec.env`、受管 `spec.dshEnv` 或父进程环境已设置大小写任意的 `LANG`（非 `C`/`POSIX`）、`LC_ALL` 或 `LC_CTYPE`，**When** Agent 执行 `bash` 命令，**Then** 保留原值不覆盖。

---

### Edge Cases

- 非 Windows 平台（macOS、Linux）不得修改 `spawnTerminal` 或执行器环境变量。
- Windows 环境变量名大小写不敏感（如 `lang`、`Lc_All`、`lc_ctype`）：判定与合并必须按大小写无关匹配，避免在 `childEnv` 中产生重复键或意外覆盖。
- 若环境已有 `LANG=C` 或 `LANG=POSIX`（且未设置 `LC_ALL`、`LC_CTYPE`）且调用方未在 `spec.env` 显式指定 `LANG`（含 `{ LANG: undefined }` 墓碑），自动提升为 `LANG=C.UTF-8`；若调用方在 `spec.env` 显式传入 `{ LANG: undefined }` 墓碑或非空值，按调用方意图保留。
- 宿主 `ctx.subprocess` 缺失、`spawnTerminal` 不可写或被其他插件再次包装时，不得抛出未捕获异常；卸载时仅在当前方法仍为本插件包装函数时还原原方法。
- 多次启用/停用功能行后重复挂载不得形成嵌套包装链或累积重复注入。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 在 Windows 平台上，当 `sidebar-file-tools` 功能行启用且宿主提供 `ctx.subprocess.spawnTerminal` 时，插件 MUST 通过可撤销副作用包装 `spawnTerminal`，在目标环境变量缺少有效 UTF-8 区域设置时注入 `LANG=C.UTF-8`。
- **FR-002**: 在 Windows 平台上，当 `bash-instead-of-pwsh` 为 Agent 会话挂载 `GitBashExecutor` 时，插件 MUST 在目标环境变量缺少有效 UTF-8 区域设置时为每次 `execute` 调用补充 `LANG=C.UTF-8`。
- **FR-003**: 环境变量判定逻辑 MUST 按大小写无关方式检查显式 `env`、`dshEnv` 与宿主继承环境中的 `LANG`、`LC_ALL` 与 `LC_CTYPE`：任一存在有效非 `C`/`POSIX` 值，或调用方在显式 `env` 中声明了 `LANG`（包括 `undefined` 墓碑），均 MUST 保持原样不覆盖。
- **FR-004**: 包装 `ctx.subprocess.spawnTerminal` MUST 使用引用相等校验在功能行停用或插件卸载时还原宿主原函数；若目标属性不可写或非本插件所包装函数，MUST 安全跳过而不破坏宿主状态。
- **FR-005**: 在非 Windows 平台上，终端与执行器环境变量均 MUST 原样透传，不做任何修改。

### Key Entities

- **GitBashUtf8EnvResult**: 环境变量补全纯函数的输入/输出结构，包含目标平台、调用方显式 `env`、可选 `dshEnv` 与基础进程环境，输出规范化后的新 `env` 记录（无变更时可返回最小副本或原引用）。
- **TerminalUtf8Bridge**: 挂载在宿主 `ctx.subprocess` 上的可逆方法包装器句柄，记录原始 `spawnTerminal`、包装函数引用与 `dispose()` 清理逻辑。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 纯函数单元测试覆盖率 100% 命中无设置、大小写变体、`C`/`POSIX` 提升、显式 `undefined` 墓碑、非 Windows 跳过、`spawnTerminal` 包装/还原/不可写降级与 `GitBashExecutor` 传参边界，`pnpm format && pnpm run full-check` 退出码为 `0`。
- **SC-002**: 在无 `~/.bashrc` 的隔离 DSH `0.3.0-rc.2` Windows 实机环境中，侧栏终端运行 `bash -i` 后 `echo "$LANG"` 返回 `C.UTF-8`，粘贴 4 个汉字并按 4 次 `Backspace` 后命令区清空且 `$ ` 提示符完整保留，零控制台报错。
- **SC-003**: 停用 `sidebar-file-tools` 后，隔离实机再次验证 `ctx.subprocess.spawnTerminal` 已恢复宿主原行为（不再注入 `LANG=C.UTF-8`）。

## Assumptions

- Windows 下 `cmd.exe` 与 PowerShell 忽略 POSIX `LANG` 环境变量，在 `spawnTerminal` 统一为缺省环境补全 `LANG=C.UTF-8` 既支持直接打开 `bash.exe`，也支持用户在默认终端内执行 `bash -i` 继承 UTF-8。
- 本特性仅补全 `LANG=C.UTF-8`，不改写用户本机 `~/.bashrc` / `~/.inputrc` 文件，也不强行覆盖用户自行设置的 `zh_CN.UTF-8` 等区域值。
