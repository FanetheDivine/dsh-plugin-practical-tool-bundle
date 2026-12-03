# Feature Specification: Git Bash Execution Backend for `bash-instead-of-pwsh`

**Feature Branch**: `feat/041-gitbash-backend`

**Created**: 2026-12-03

**Status**: Approved

**Input**: User description: "使用gitbash而不是rubash作为实际的执行层。用用户电脑的gitbash。desc里说明这是gitbash 存在 不能通过argv注明参数 路径解析问题等。报错消息加一句 让模型注意这是gitbash的问题"

## Open Decisions

（全部需求决策已在 2026-12-03 澄清完成，当前无未决项。）

## Clarifications

### Session 2026-12-03

- [D-001] Q: 用户本机 Git Bash 的发现策略与配置覆盖？ -> A: 按优先级自动发现并支持显式覆写：插件配置 `bashPath` / 环境变量 `DSH_GIT_BASH_PATH` → Windows 注册表 `HKLM/HKCU\SOFTWARE\GitForWindows` → `PATH` 中 `git.exe` 推导同安装目录 `bin\bash.exe` → 常见 Git for Windows 安装路径。优先选择 `bin\bash.exe`（自动带 `/mingw64/bin` 与 `/usr/bin`），排除 WSL 的 `System32\bash.exe` / `WindowsApps\bash.exe` 与非 Git Bash 可执行文件。
- [D-002] Q: 是否从本包彻底移除 `dsh-bash-native` 依赖？ -> A: 彻底移除 `dsh-bash-native`（消除约 51 MB 安装体积与 rubash 依赖），改由本插件基于宿主 `LocalBashExecutor` 机制直接调用用户本机 Git Bash，复用宿主超时、后台任务、输出截断落盘与 `$DSH_*` 环境变量能力。
- [D-003] Q: 鉴于实测 Git Bash 在 Windows `windows-acl` 低完整性沙箱下会报 `couldn't create signal pipe, Win32 error 5` 崩溃，非 `danger-full-access` 会话如何处理？ -> A: 仅在会话处于 `danger-full-access` 模式（或未启用文件沙箱策略的部署）时将 `pwsh` 替换为 Git Bash；会话处于 `read-only` 或 `workspace-write` 等受限模式时保留宿主 `pwsh`。会话运行中切换沙箱模式时动态同步（切到 `danger-full-access` 立即替换，切回受限模式立即恢复 `pwsh`）。
- [D-004] Q: `bash` 顶层描述要点及 `slim-tool-schema` 的协同方式？ -> A: `bash` 描述明确说明运行在 Windows 本机 Git Bash（MSYS2）、通过 `bash -c` 执行不能通过独立 argv 传参、以及 MSYS 路径自动转换与 Windows/POSIX 路径解析问题（含 `workdir` 用 Windows 原生路径、空格引号与按需 `MSYS_NO_PATHCONV=1` / 双斜杠规避）。同时移除 `slim-tool-schema` 覆写 `bash`/`pwsh` 顶层 `description` 的功能，该行只裁剪 `sandbox_permissions` 与 `justification` 参数。
- [D-005] Q: 报错消息附加「提醒模型注意这是 Git Bash 问题」的触发条件与文案风格？ -> A: 前景命令出现非零退出码、超时或启动/执行失败时，在结果末尾追加一句英文提示，提醒模型排查是否为 Git Bash（MSYS2 路径转换、参数引号/argv 解析、Windows/POSIX 路径差异）引起；退出码 0 与用户主动中止不追加。
- [D-006] Q: 是否默认保持 Git Bash 原生 MSYS 路径转换行为？ -> A: 保持默认行为，不全局注入 `MSYS_NO_PATHCONV=1`，由描述和报错提示引导模型按需临时设置。
- [D-007] Q: 用户可见文案同步范围？ -> A: 重写并精简 `README.md` 与相关行元数据文案（`locale/`、`rows/*/locale/`、`package.json` 等），提高可读性，仅从用户视角简洁说明功能与局限，同步更新对应 `docs/` 文档。

## Review Record

- 2026-12-03 | Decision: Approved | Scope: current full document | Open items: none | Risks: relies on host runtime `@deepseek-ai/dsh-bash-local`, `@deepseek-ai/dsh-tool-bash`, `ctx.sandboxPolicy`, and `session/event`; falls back to `pwsh` when local Git Bash is unavailable

## User Scenarios & Testing *(mandatory)*

### User Story 1 - `danger-full-access` 会话在 Windows 上用本机 Git Bash 执行 `bash` (Priority: P1)

Windows 用户启用 `bash-instead-of-pwsh` 行后，在 `danger-full-access` 权限模式的会话里，`pwsh` 被替换为由用户电脑 Git Bash 执行的 `bash` 工具；在 `read-only` 或 `workspace-write` 受限模式下保留宿主 `pwsh` 以维持文件沙箱约束。

**Why this priority**: 用真实本机 Git Bash 替代 rubash 是本需求的核心价值，同时按权限模式分流避免 Git Bash 在 Windows 受限令牌下崩溃且不破坏受限模式的沙箱保证。

**Independent Test**: 在装有 Git for Windows 的 Windows 环境中启用该行，分别在 `danger-full-access` 与 `workspace-write`/`read-only` 会话下检查可见工具及实际命令执行结果，并验证会话运行中切换权限模式可实时同步。

**Acceptance Scenarios**:

1. **Given** Windows 宿主机已安装 Git for Windows、`bash-instead-of-pwsh` 已启用且会话权限模式为 `danger-full-access`，**When** 新建或已有可见 `pwsh` 的会话解析工具并执行 `bash` 命令，**Then** 会话隐藏 `pwsh`、暴露 `bash`，并由用户本机 Git Bash 执行命令返回真实结果。
2. **Given** 会话权限模式为 `read-only` 或 `workspace-write`，**When** `bash-instead-of-pwsh` 已启用，**Then** 会话保留宿主原有 `pwsh` 工具，不挂载 Git Bash。
3. **Given** 一个已打开的会话在 `workspace-write` 与 `danger-full-access` 之间切换权限模式，**When** 宿主记录 `sandbox/mode` 事件，**Then** 切到 `danger-full-access` 时替换为 Git Bash `bash`，切回受限模式时立即卸载替换并恢复 `pwsh`。
4. **Given** Windows 宿主机未安装 Git Bash 或找到的路径不可执行，**When** 本行启动并探测，**Then** 所有会话保留 `pwsh` 照常可用，并在日志记录一条包含失败原因的 warning。
5. **Given** 用户在 Plugins 页停用 `bash-instead-of-pwsh` 行，**When** 会话继续下一步，**Then** 全部替换被释放，会话恢复宿主原有 `pwsh`。

---

### User Story 2 - 工具描述清晰告知模型 Git Bash 特性与限制 (Priority: P1)

模型在调用 `bash` 前读取工具描述，能明确获知执行层为 Windows 上的本机 Git Bash（MSYS2），理解无法通过独立 argv 传参、MSYS 自动路径转换及 Windows/POSIX 路径解析问题，并知道按需规避方法。同时 `slim-tool-schema` 不再覆写 `bash`/`pwsh` 顶层描述，两者同时开启互不干扰。

**Why this priority**: 准确的顶层描述直接减少模型在 Git Bash 下因参数解析与路径改写引发的首次失败率。

**Independent Test**: 检查替换后会话暴露给模型的 `bash` 工具定义（含同时开启 `slim-tool-schema` 的场景），确认 `description` 完整保留 Git Bash 声明、argv 限制与 MSYS 路径解析说明。

**Acceptance Scenarios**:

1. **Given** 会话已完成 `pwsh` 到 Git Bash `bash` 的替换，**When** 读取模型可见的 `bash` 工具定义，**Then** `description` 包含：Git Bash（Windows/MSYS2）执行环境、命令通过 `bash -c` 传入无法通过独立 argv 传参、MSYS 路径自动转换（如 `/` 开头参数被改写）与 Windows/POSIX 路径解析注意事项及规避方式。
2. **Given** `slim-tool-schema` 行已启用（无论是否与 `bash-instead-of-pwsh` 同时启用），**When** 检查原生会话中 `bash`、`pwsh`、`edit`、`write` 工具定义，**Then** 仅移除 `sandbox_permissions` 与 `justification` 参数，各工具原有的顶层 `description` 保持不变。

---

### User Story 3 - 命令报错时提醒模型注意 Git Bash 环境因素 (Priority: P2)

当 `bash` 命令执行失败（非零退出码、超时或启动/执行报错）时，返回给模型的报错内容在原有输出与状态标记末尾附带一句英文提示，提醒模型排查问题是否源于 Git Bash 的参数解析、引号转义或 MSYS 路径转换机制。

**Why this priority**: 在失败瞬间给出针对性提醒，帮助模型立刻定位 Git Bash 常见陷阱，避免盲目重复试错。

**Independent Test**: 执行失败命令（非零退出码）、超时命令与成功命令（退出码 0），验证前两者末尾包含 Git Bash 排查提示句，后者不包含。

**Acceptance Scenarios**:

1. **Given** 会话使用 Git Bash 执行 `bash` 命令，**When** 命令返回非零退出码或超时，**Then** 模型收到的渲染结果保留原有 stdout/stderr 与退出码/超时标记，并在末尾附加一句英文 Git Bash 排查提示。
2. **Given** 会话使用 Git Bash 执行 `bash` 命令，**When** 进程启动或执行发生基础设施错误，**Then** 返回给模型的错误消息附带同一句英文 Git Bash 排查提示。
3. **Given** 会话使用 Git Bash 执行 `bash` 命令，**When** 命令以退出码 0 正常结束或被用户主动中止，**Then** 返回结果不包含该 Git Bash 报错提示句。

---

### User Story 4 - 面向用户的精简可读文案与文档 (Priority: P2)

插件详情页（`README.md`）与插件列表元数据（`locale/`、`rows/*/locale/`、`package.json`）用简洁、清晰的用户视角语言重写，直接说明每项功能做什么以及关键局限，去掉冗余内部实现细节；开发文档（`docs/`）同步反映最新机制与已知风险。

**Why this priority**: 此次既移除了 51 MB 依赖、切换了本机 Git Bash 后端、增加了权限模式限制，也简化了 `slim-tool-schema` 行为，清晰的用户文案能避免误解。

**Independent Test**: 审阅 `README.md`、`locale/*.json`、`rows/*/locale/*.json`、`docs/how-it-works.md`、`docs/known-risks.md`，验证符合写作规范与宪章原则 III 的文档归属边界。

**Acceptance Scenarios**:

1. **Given** 用户在插件详情页浏览 `README.md`，**When** 查看各功能小节，**Then** 每项功能用简短易读的语言说清用途与局限，不包含内部文件名、源码机制或过时说明。

---

### Edge Cases

- 本机存在多个 `bash.exe`（如 `C:\Windows\System32\bash.exe`、`WindowsApps\bash.exe` 或其他非 Git Bash 二进制）时，探测逻辑必须校验并只接受真实 Git for Windows 的 Bash，避免误选中 WSL。
- Git Bash 安装在含空格目录或非默认盘符（例如自定义路径）时，仍可通过配置 `bashPath`、环境变量 `DSH_GIT_BASH_PATH`、注册表或 `PATH` 中的 `git.exe` 正确定位并启动。
- 用户同时配置了 `bashPath` 和 `DSH_GIT_BASH_PATH` 时，按确定优先级选取；显式指定路径无效时给出清晰失败原因，不静默忽略错误配置。
- `bash` 命令含双引号、单引号、换行、美元符号、管道或空格路径时，完整作为 `-c` 脚本文本交给 Git Bash 执行。
- 后台任务（`run_in_background`）与超时转后台（`promoteOnTimeout`）、输出截断落盘、受管 `$DSH_*` 环境变量及进程树清理行为与宿主 `LocalBashExecutor` + `dsh-tool-bash` 保持一致。
- 宿主未挂载 `sandboxPolicy` 服务时，视为无文件沙箱限制，允许替换为 Git Bash。
- 非 Windows 平台加载本行时直接跳过，不改动原生 `bash` 工具。
- 宿主已存在非本行挂载的 `bash` 工具（例如某预设自行提供 `bash` 且无 `pwsh`）时，保持原样不干预。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 在 Windows 平台上，`bash-instead-of-pwsh` 行 MUST 使用用户本机安装的 Git Bash 作为 `bash` 工具的执行后端，并从本包彻底移除 `dsh-bash-native` 依赖。
- **FR-002**: 本行 MUST 按优先级定位用户本机 Git Bash 可执行文件：插件配置 `bashPath` → 环境变量 `DSH_GIT_BASH_PATH` → Windows 注册表 `HKLM/HKCU\SOFTWARE\GitForWindows` → `PATH` 中 `git.exe` 推导同安装目录的 `bin\bash.exe` → 常见 Git for Windows 安装路径。优先选择 `bin\bash.exe`，并校验可执行文件为真实 Git Bash（排除 WSL 与非 Git Bash 实现）。
- **FR-003**: 本机未找到可用 Git Bash 或显式指定的路径校验失败时，本行 MUST 保留所有会话的 `pwsh` 工具，记录一条包含具体原因与候选路径信息的 warning，不阻断会话运行。
- **FR-004**: 本行 MUST 仅对处于 `danger-full-access` 模式的会话（或未挂载 `sandboxPolicy` 服务的无沙箱部署）将可见的 `pwsh` 替换为 Git Bash `bash`；处于 `read-only`、`workspace-write` 等受限模式的会话 MUST 保留宿主 `pwsh`。
- **FR-005**: 当会话运行中通过 `sandbox/mode` 事件切换沙箱模式时，本行 MUST 动态同步：进入 `danger-full-access` 时挂载 Git Bash `bash` 并隐藏 `pwsh`；离开 `danger-full-access` 进入受限模式时释放挂载并恢复 `pwsh`。
- **FR-006**: 替换后的 Git Bash 执行器 MUST 复用宿主 `LocalBashExecutor` 契约，完整保留超时、后台任务、输出截断与落盘、中止清理、`workdir` 与受管 `$DSH_*` 环境变量能力，且不全局强设 `MSYS_NO_PATHCONV=1`。
- **FR-007**: 替换后的 `bash` 工具顶层 `description` MUST 明确说明：命令在 Windows 本机 Git Bash（MSYS2）中通过 `bash -c` 执行；无法通过独立 argv 传递参数，需注意命令引号与转义；存在 MSYS 自动路径转换（如 `/` 开头参数被改写）及 Windows/POSIX 路径解析差异（`workdir` 使用 Windows 原生路径、含空格路径加引号、按需使用 `MSYS_NO_PATHCONV=1` 或双斜杠 `//` 规避）。
- **FR-008**: 前景 `bash` 命令出现非零退出码、超时或启动/执行失败时，返回给模型的文本或错误消息 MUST 在末尾附带一句英文提示，提醒模型排查错误是否由 Git Bash（MSYS2 路径转换、引号/argv 解析、Windows/POSIX 路径差异）引起。
- **FR-009**: 命令以退出码 0 正常完成或因用户主动中止结束时，返回结果 MUST 不附带该 Git Bash 报错提示句。
- **FR-010**: `slim-tool-schema` 行 MUST 移除覆写 `bash` 与 `pwsh` 顶层 `description` 的行为，仅保留移除 `bash`、`pwsh`、`edit`、`write` 参数中的 `sandbox_permissions` 与 `justification`。
- **FR-011**: 停用 `bash-instead-of-pwsh` 行或释放会话时，本行 MUST 卸载会话内挂载的隔离 `shell` 领域与 `bash` 工具并解除 `pwsh` 隐藏，使宿主 `pwsh` 立即恢复。
- **FR-012**: 非 Windows 平台上，`bash-instead-of-pwsh` 行 MUST 直接跳过，不注册服务、不发出告警、不改动工具。
- **FR-013**: MUST 重写并精简 `README.md` 与 `locale/`、`rows/bash-instead-of-pwsh/locale/`、`rows/slim-tool-schema/locale/`、`package.json` 的用户可见描述，仅从用户视角清晰陈述功能与局限，并同步更新 `docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md` 与 `AGENTS.md`。

### Key Entities

- **Local Git Bash Installation**: 用户本机安装的 Git for Windows 及其 `bin\bash.exe`（或备选 `usr\bin\bash.exe`）；属性包括可执行路径、版本校验结果、探测来源与不可用原因。
- **Git Bash Shell Executor**: 注册在会话隔离 `shell` 领域内的执行器服务，将命令委托给用户本机 Git Bash 执行并继承宿主 `LocalBashExecutor` 语义。
- **Session Swap Gate**: 结合平台、本机 Git Bash 就绪状态、会话可见 `pwsh` 状态与会话当前 `sandboxPolicy` 模式决定是否挂载或释放替换的判定状态。
- **Error Hint Decorator**: 对替换后 `bash` 工具的前景失败结果与基础设施错误追加 Git Bash 排查提示的包装层。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 本包移除 `dsh-bash-native` 依赖，`package.json` 与 `pnpm-workspace.yaml` 不再引用 `dsh-bash-native`。
- **SC-002**: 在装有 Git for Windows 的 Windows 环境中，启用本行后 `danger-full-access` 会话的 `bash` 命令 100% 由用户本机 Git Bash 执行；`read-only` 与 `workspace-write` 会话 100% 保留 `pwsh`；运行中切换权限模式可实时切换工具。
- **SC-003**: 模型可见的 `bash` 工具描述 100% 包含 Git Bash 环境声明、无法通过 argv 传参说明与 MSYS 路径解析/转换说明；开启 `slim-tool-schema` 时该描述 100% 保持原样不被覆盖。
- **SC-004**: 前景 `bash` 非零退出、超时及启动失败响应 100% 附带英文 Git Bash 排查提示；退出码 0 与主动中止响应 0% 误附带。
- **SC-005**: 未检测到可用 Git Bash 时，会话降级保留 `pwsh` 的成功率 100%，且记录含原因的 warning。
- **SC-006**: 单元测试、打包产物测试与 `pnpm format && pnpm check && pnpm build` 全部通过；文档更新符合写作规范与宪章原则 III、V。

## Assumptions

- Windows 目标用户已自行安装 Git for Windows；未安装时优雅回退到宿主 `pwsh`。
- 宿主继续提供 `@deepseek-ai/dsh-bash-local`、`@deepseek-ai/dsh-tool-bash` 与 `ctx.sandboxPolicy` / `session/event` 机制。
- 本机 Git Bash 执行器在 `danger-full-access` 下无需经过 `windows-acl` 沙箱，直接以当前用户权限通过 `ctx.subprocess` 启动。
