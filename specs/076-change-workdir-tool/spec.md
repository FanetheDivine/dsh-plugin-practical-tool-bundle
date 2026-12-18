# Feature Specification: change_workdir 工具

**Feature Branch**: `feat/076-change-workdir-tool`

**Created**: 2026-12-18

**Status**: Approved

**Input**: User description: "之前dsh有一个 working directory工具 但是在新版本移除了 我希望将其添加进来(添加类似的能力) 给所有预设 名字改为change_workdir 参数为path 是相对于工作区的路径 path:undefined '' '/' 都等于改回工作区；必须是工作区的子路径"

## Open Decisions

（无未决事项）

## Clarifications

### Session 2026-12-18

- [D-001] Q: `change_workdir` 能力应接入现有 `agent-tools` 功能行并增加独立开关，还是作为独立功能行声明？ -> A: 接入 `agent-tools` 行并新增 `changeWorkdir` 开关（默认开启）。
- [D-002] Q: 「给所有预设」是否排除仅允许 `web_search` 与 `web_fetch` 的纯聊天预设 `chat`？ -> A: 采用宿主层 `tools.register()` 工具注入；未配置独立工具白名单的预设（`standard`、`ptc`、`cordis`、`lite`、`minimal` 与自定义预设）自动获得该工具，`chat` 预设维持既有白名单不变。
- [D-003] Q: 除 `undefined`、`''` 与 `'/'` 回到工作区外，如何处理 `'.'`、空白字符串与 `'/sub'`？ -> A: 采用宽松解析：`undefined`、空白字符串、`''`、`'/'`、`'.'` 与 `'./'` 均回到工作区根目录，其余输入均尝试按工作区子目录解析，并强制校验最终规范路径位于工作区根目录之内。
- [D-004] Q: 会话通过 `enter_worktree` 处于工作树中时，`change_workdir` 的工作区根基准如何确定？ -> A: 始终以会话初始工作区根目录（`session.header.cwd`，缺失时回退部署默认目录）为基准。
- [I-001, I-002] 依据 `issues.md` 纳入两项新需求：新增 `US5`/`FR-011`～`FR-012`/`SC-005`（移除 `bash` 的 `workdir` 参数）与 `US6`/`FR-013`～`FR-014`/`SC-006`（移除 `official-features` 的「Worktree 配置」）。
- [D-005] Q: 会话切换到子目录后，是否需要额外向模型注入初始 `Workspace root` 上下文？ -> A: 不额外注入系统提示词上下文；改为在 `change_workdir` 返回值中同时返回 `cwd` 与 `workspace`（工作区根目录）。
- [D-006] Q: 移除 `bash` 工具的 `workdir` 参数应由哪项开关控制？ -> A: 随 `changeWorkdir` 开关一并生效（开启 `change_workdir` 时同步移除，关闭时恢复）。
- [D-007] Q: 移除 `bash` 的 `workdir` 时，描述文本与 `pwsh` 是否同步处理？ -> A: `bash` 与 `pwsh` 均移除 `workdir` 参数，并同步清理各自工具描述中引导传递 `workdir` 的语句。

- [I-004] 依据 `issues.md` 修订 `change_workdir` 路径解析与返回规则：接受各类风格路径（正/反斜杠、MSYS `/c/...`、Windows 盘符与 POSIX 绝对路径），相对路径基于会话当前 `workingDirectory`（`ctx.workingDirectory.get(session)`）解析，目标须为 `workspaceRoot` 或其子文件夹；失败返回 `"The workspace root is <workspaceRoot>. New working directory must ..."`。
- [I-005] 依据 `issues.md` 修订工具与 `path` 描述、解析顺序与成功文案：仅省略 `path` 或传空串/空白串时复位至 `workspaceRoot`（`"/"` 不再作为复位别名）；其余输入先尝试按绝对路径解析，再尝试按相对当前 `workingDirectory` 解析；切到子目录返回 `"Working directory changed"`，回到工作区根目录返回 `"Working directory reset to workspace root"`。

## Review Record

- 2026-12-19 | Decision: Approved | Scope: current full document (with I-005) | Open items: none | Risks: `workspace-write` 模式下切换到子目录会同步收缩可写边界；处于 `enter_worktree` 工作树中切回初始工作区后需重新进入工作树方可执行 `exit_worktree`

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 切换到工作区子目录开展后续操作 (Priority: P1)

Agent 在 monorepo 或多子项目工作区中工作时，可以调用 `change_workdir` 将会话当前工作目录切换到工作区内的指定子目录，使后续文件读写、搜索和命令执行默认以该子目录为基准，且该状态在会话重放后保持。

**Why this priority**: 这是移除旧版工作目录工具后用户最核心的诉求，直接决定多子目录项目中的操作效率与路径一致性。

**Independent Test**: 在一个包含子目录的工作区会话中调用 `change_workdir` 传入相对子路径，验证返回值、后续相对路径工具行为以及上下文提示中的当前工作目录均更新为该子目录。

**Acceptance Scenarios**:

1. **Given** 会话工作区根目录存在子目录 `packages/app`，**When** Agent 调用 `change_workdir` 并传入 `path: "packages/app"`（或 `"packages\\app"`、工作区内 Windows/POSIX/MSYS 绝对路径），**Then** 会话当前工作目录变更为 `packages/app` 的规范绝对路径，工具返回成功文本 `"Working directory changed"`。
2. **Given** 会话当前工作目录已位于 `packages/app` 且同级存在 `packages/lib`，**When** Agent 调用 `change_workdir` 并传入相对路径 `path: "../lib"` 或工作区内绝对路径，**Then** 相对路径基于当前工作目录（`packages/app`）解析并校验仍在工作区根目录之内，成功切换至 `packages/lib`。

---

### User Story 2 - 切回工作区根目录 (Priority: P1)

Agent 在子目录完成阶段性任务后，可以通过省略 `path`、传 `undefined` 或传空字符串（含空白字符串）将会话工作目录改回工作区根目录，或通过相对路径 `".."` / 工作区绝对路径返回工作区根目录。

**Why this priority**: 切回工作区根目录与切换子目录构成完整闭环，否则会话一旦进入子目录便无法回到顶层继续全局操作。

**Independent Test**: 在当前工作目录位于子目录的会话中，分别测试省略 `path`、`undefined`、`""`、`" "`、`".."` 及工作区根目录绝对路径，验证均返回 `"Working directory reset to workspace root"` 并恢复工作区根目录。

**Acceptance Scenarios**:

1. **Given** 会话当前工作目录位于子目录，**When** Agent 调用 `change_workdir` 且省略 `path` 或传入 `undefined`，**Then** 会话当前工作目录改回会话初始工作区根目录并返回 `"Working directory reset to workspace root"`。
2. **Given** 会话当前工作目录位于子目录，**When** Agent 调用 `change_workdir` 并传入 `""` 或空白字符串，**Then** 会话当前工作目录改回会话初始工作区根目录并返回 `"Working directory reset to workspace root"`。
3. **Given** 会话当前工作目录本就位于工作区根目录，**When** Agent 调用 `change_workdir` 请求切回根目录（或传入 `"."` 保持当前目录），**Then** 调用成功且不产生多余的目录变更记录。

---

### User Story 3 - 在各类 Agent 预设中统一可用并支持配置开关 (Priority: P2)

无论用户新建会话时选择 `standard`、`ptc`、`cordis`、`lite`、`minimal` 还是自定义预设，只要 `agent-tools` 行的 `changeWorkdir` 开关开启，Agent 均可直接或在程序工具绑定中发现并调用 `change_workdir`；用户可在 Plugins 页配置面板中热切换该开关。

**Why this priority**: 满足全预设可用与包内既有一致的配置管理体验。

**Independent Test**: 分别使用原生预设与 `ptc` 预设检查工具列表与程序 SDK 绑定，并通过配置开关关闭后验证工具立即下线。

**Acceptance Scenarios**:

1. **Given** `agent-tools` 行启用且 `changeWorkdir` 为开启（默认），**When** 使用原生工具预设（如 `standard`、`cordis`、`lite`、`minimal`）创建会话，**Then** 模型工具目录包含 `change_workdir`。
2. **Given** `agent-tools` 行启用且 `changeWorkdir` 为开启，**When** 使用程序调用预设（`ptc`）创建会话，**Then** 程序工具 SDK 绑定包含 `change_workdir` 且可在程序内调用。
3. **Given** 用户在 `agent-tools` 配置面板关闭 `changeWorkdir` 并保存，**When** 配置热更新完成，**Then** `change_workdir` 工具立即注销，重新开启后立即恢复。

---

### User Story 4 - 拒绝越界与无效目录切换 (Priority: P1)

当模型传入试图逃逸工作区根目录的路径、工作区外绝对路径、指向普通文件的路径或不存在的目录时，工具拒绝变更并保持原工作目录不变。

**Why this priority**: 工作目录直接影响相对路径工具解析与沙箱写入边界，越界路径必须严格拦截。

**Independent Test**: 传入 `../outside`、工作区外绝对路径、符号链接指向工作区外的路径、普通文件路径以及不存在的路径，验证调用均报错且当前工作目录保持不变。

**Acceptance Scenarios**:

1. **Given** 会话工作区为有效目录，**When** Agent 传入逃逸工作区的相对路径（如 `../other`）或工作区外的绝对路径，**Then** 工具返回参数错误且错误消息以 `"The workspace root is <workspaceRoot>. New working directory must ..."` 明确告知工作区根目录与合法范围，当前工作目录不变。
2. **Given** 工作区内存在指向工作区外目录的符号链接或联接点，**When** Agent 尝试切换到该路径，**Then** 系统按规范真实路径校验越界并拒绝切换。
3. **Given** 传入的目标路径不存在或为普通文件，**When** Agent 调用 `change_workdir`，**Then** 工具返回错误且当前工作目录不变。

---

### User Story 5 - 移除 `bash` 与 `pwsh` 工具的 `workdir` 参数 (Priority: P2)

在启用 `changeWorkdir` 统一管理会话工作目录后，模型在调用 `bash` 与 `pwsh` 工具时不再看到每条命令独立的 `workdir` 参数，且工具描述中不再引导使用 `workdir`，减少工具 Schema 冗余并统一通过 `change_workdir` 切换目录。

**Why this priority**: 避免 `bash`/`pwsh` 的 `workdir` 与 `change_workdir` 职责重叠，统一模型切换工作目录的行为路径。

**Independent Test**: 检查原生会话、`pwsh` 会话与 Git Bash 替换后的 `bash` 工具定义，确认 `parameters.properties` 与 `required` 均不含 `workdir`，且 `description` 不再包含引导传 `workdir` 的表述。

**Acceptance Scenarios**:

1. **Given** `agent-tools` 行的 `changeWorkdir` 开启，**When** 会话注册或刷新 `bash` 与 `pwsh` 工具（含标准宿主 `bash`/`pwsh` 与 Windows Git Bash 替换后的 `bash`），**Then** 二者的工具参数定义中不再包含 `workdir`，且描述文本不再要求传 `workdir`。
2. **Given** `changeWorkdir` 关闭或 `agent-tools` 行停用，**When** 会话刷新或新建，**Then** 恢复宿主原有的 `bash`/`pwsh` `workdir` 参数与描述。

---

### User Story 6 - 移除「Worktree 配置」能力与界面 (Priority: P2)

在 `official-features`（「官方插件配置」）中移除「Worktree 配置」区块、后端 `/worktree-config` 路由、启动时自动改写宿主 `worktree` 行配置的行为以及默认 `worktree` 配置项，使官方插件配置页仅保留「上下文压缩配置」与「关闭的插件配置」。

**Why this priority**: 精简 `official-features` 行职责，不再由本包干预或展示宿主 `@deepseek-ai/dsh-experimental-worktree` 目录配置。

**Independent Test**: 打开官方插件配置面板并检查 `official-features` 路由注册，确认仅存在上下文压缩配置与官方宿主行开关，不再注册 `/worktree-config` 路由或展示 Worktree 区块。

**Acceptance Scenarios**:

1. **Given** `official-features` 行启用，**When** 渲染官方插件配置面板，**Then** 界面按顺序仅展示「上下文压缩配置」与「关闭的插件配置」，不渲染「Worktree 配置」区块。
2. **Given** `official-features` 行启用且宿主存在未配置自定义目录的 `worktree` 行，**When** 插件启动，**Then** 不再自动向宿主 `worktree` 行写入 `worktrees`，也不再注册 `/worktree-config` HTTP 路由。

---

### Edge Cases

- 工作区根目录或目标子目录在大小写不敏感文件系统（如 Windows）上存在大小写差异时，包含判断按规范路径正确识别。
- `path` 包含多余斜杠（如 `///`、`packages/app/`、`/packages/app/`）或中间 `./` 段时，能正确规范化并校验边界。
- 通过 `a/b/../../other` 等混合段构造逃逸路径时，必须在切换前拦截。
- 非法字符或包含 NUL 字节的输入被直接拒绝。
- 会话无宿主调用代理（非 Agent 上下文）或工作目录服务不可用时，返回明确错误。
- 会话当前处于通过 `enter_worktree` 进入的工作树中时，调用 `change_workdir` 仍以会话初始工作区根目录解析目标并校验子路径边界。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `agent-tools` 行 MUST 新增默认开启的 `changeWorkdir` 布尔配置选项，并在 Plugins 页 `agent-tools` 配置面板中提供对应开关，支持热切换。
- **FR-002**: 当 `changeWorkdir` 开启时，系统 MUST 在宿主工具注册表注入名为 `change_workdir` 的工具，自动覆盖未配置工具白名单的各类预设（含 `standard`、`ptc`、`cordis`、`lite`、`minimal` 与自定义预设）；`chat` 预设维持既有白名单。
- **FR-003**: `change_workdir` MUST 接受可选字符串参数 `path`；仅当省略 `path`、`undefined`、`''` 或空白字符串时，MUST 将目标解析为会话初始工作区根目录。
- **FR-004**: 对其余非空 `path` 值，`change_workdir` MUST 先尝试解析为绝对路径（支持 Windows 盘符、UNC、MSYS `/c/...` 与 POSIX 绝对路径），再尝试基于当前 `workingDirectory`（`ctx.workingDirectory.get(session)`）解析为相对路径（支持正/反斜杠、`.`、`..`）；两者均不符合要求时报错。
- **FR-005**: `change_workdir` MUST 校验目标目录解析后的规范真实路径等于会话初始工作区根目录或为其子文件夹，拒绝任何逃逸工作区的相对路径、工作区外绝对路径或外指符号链接，并在错误中返回 `"The workspace root is <workspaceRoot>. New working directory must ..."`。
- **FR-006**: `change_workdir` MUST 校验目标路径存在且为目录；目标不存在或为非目录时返回以 `"The workspace root is <workspaceRoot>. New working directory must ..."` 开头的错误且不修改当前工作目录。
- **FR-007**: 校验通过后，`change_workdir` MUST 通过宿主工作目录机制提交目录变更，使后续文件、搜索、命令工具以及会话目录观察视图同步使用新目录，并在目录实际变化时记录变更通知。
- **FR-008**: 当解析后的目标目录与会话当前工作目录一致时，`change_workdir` MUST 成功返回且不重复记录变更。
- **FR-009**: 工具与 `path` 描述 MUST 清晰简洁说明切换至工作区根或其子目录及绝对/相对当前工作目录规则；切换到工作区根目录时返回文本 `"Working directory reset to workspace root"`，切换到子目录时返回文本 `"Working directory changed"`，结构体返回值包含 `{ message, cwd, workspace }`。
- **FR-010**: 关闭 `changeWorkdir` 开关或停用/卸载 `agent-tools` 行时，MUST 干净注销 `change_workdir` 工具注册且不影响现有会话基础功能。
- **FR-011**: 当 `changeWorkdir` 开启时，系统 MUST 从会话可见的 `bash` 与 `pwsh` 工具参数 Schema 中移除 `workdir` 字段，兼容标准宿主 `bash`/`pwsh`、Windows Git Bash 替换后的 `bash` 以及 PTC SDK 绑定，并在 `changeWorkdir` 关闭或 `agent-tools` 行停用时恢复原有参数定义。
- **FR-012**: 当 `changeWorkdir` 开启时，系统 MUST 同步清理 `bash`、`pwsh` 及 Windows Git Bash 替换后 `bash` 描述中引导传入 `workdir` 的语句，并保留原有命令执行与路径转换注意事项（若 Git Bash 描述提及路径差异，改为明确基于当前工作目录说明）；开关关闭或行停用时恢复原描述。
- **FR-013**: `official-features` 行 MUST 移除全部「Worktree 配置」相关功能，包括后端配置服务、`/worktree-config` HTTP 路由、启动时自动写入宿主 `worktree` 行默认目录逻辑、`cordis.patch.yml` 中的 `worktree` 默认配置字段与前端 `WorktreeConfigSection` 面板区块。
- **FR-014**: `official-features` 行的元数据文案、前端字典（移除 `worktreeConfig.*` 键）、用户文档与技术文档 MUST 同步移除「Worktree 配置」相关描述。

### Key Entities *(include if feature involves data)*

- **工作区根目录**: 会话初始项目目录，是 `change_workdir` 解析相对路径与判定子路径边界的唯一基准。
- **会话当前工作目录**: 会话当前生效的工作目录状态，随 `change_workdir` 提交而持久更新，并驱动后续工具执行与前端目录展示。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 覆盖省略 `path`、`undefined`、`''`、空白字符串、先绝对再相对解析顺序、基于当前工作目录的相对路径（`sub`、`./sub`、`../sibling`、`packages\\app`）、Windows/POSIX/MSYS 绝对路径、越界路径（含 `"/"`）、外指符号链接、不存在路径、文件路径以及 `"Working directory changed"` / `"Working directory reset to workspace root"` / `"The workspace root is ..."` 返回文案的自动化测试全部通过。
- **SC-002**: 原生预设与程序调用预设（`ptc`）均可正确发现并调用 `change_workdir`。
- **SC-003**: 切换目录后，同会话后续工具调用、沙箱工作区基准与工作目录上下文提示均反映新目录，切回工作区根目录后恢复一致。
- **SC-004**: 配置面板可切换 `changeWorkdir` 开关并热生效，关闭开关或停用 `agent-tools` 行后工具立即从可用目录中移除。
- **SC-005**: 自动化测试覆盖 `changeWorkdir` 开启与关闭时 `bash` 与 `pwsh` 参数中 `workdir` 的移除与恢复及描述文本清理（含原生会话、PTC 与 Git Bash 替换场景）。
- **SC-006**: `official-features` 不再注册 `/worktree-config` 路由、不再修改宿主 `worktree` 行配置，且配置面板仅渲染上下文压缩与关闭的插件配置两区块；相关测试与文档同步通过。

## Assumptions

- 宿主运行环境已提供工作目录核心服务与上下文注入机制。
- 纯聊天预设 `chat` 仅保留 `[web_search, web_fetch]` 联网工具白名单，不需要文件系统工作目录切换能力。
- 用户所指「以前 DSH 的 working directory 工具」对应现在通过工作目录服务持久切换会话 `workingDirectory` 并触发模型可见通知的等价能力。
