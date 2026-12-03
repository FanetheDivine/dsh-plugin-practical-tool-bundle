# Feature Specification: 不区分预设用 bash 替换 pwsh 工具

**Feature Branch**: `feat/038-pwsh-bash-swap`

**Created**: 2026-12-02

**Status**: Waived

**Input**: User description: "现在这个插件包 只有简洁模式有bash。我希望从简洁模式去除bash 改为标准模式的'pwsh'或者bash 然后新写一个行 将pwsh工具替换为bash。意思就是 不区分预设的将pwsh替换为bash"

## Open Decisions

None.

## Clarifications

### Session 2026-12-02

- [D-001] Q: 新行替换的范围：只替换会话可见的 `pwsh` 工具，还是按预设 id 指定预设？ -> A: 用户输入明确「不区分预设」：任一预设只要会话可见 `pwsh` 即替换。
- [D-005] Q: 简洁模式在 Windows 的 shell 声明：保留 `pwsh` 行并由新行替换，还是保留现有简洁模式自带的 bash 行为？ -> A: 简洁模式改为与标准模式相同的声明，删除自带的引擎探测与 shell 组组合。
- [D-007] Q: 替换后的工具名与提示词：工具的对外名称、描述与 shell 环境说明段是否与宿主 `bash` 工具一致？ -> A: 对外名称、参数、结果契约与 shell 环境说明段沿用宿主 `bash` 工具。
- [D-002] Q: Windows 上引擎不可用时的表现：保持 `pwsh` 并告警，还是隐藏 `pwsh` 使会话没有 shell？ -> A: 保持 `pwsh` 并输出 warning。
- [D-003] Q: 生效时点：只对新会话生效，还是同时作用于已打开会话的后续步骤？ -> A: 先找 DSH 的会话创建时机。探索结论：DSH 没有供插件使用的 buildAgent 钩子；`agent/created` 串行 await 且早于首次提示词装配；`agent/pre-step` 在工具解析之后触发，改在它会晚一步。因此用 `agent/created` 加启用时清扫已打开会话。
- [D-004] Q: 新行默认状态：默认启用，还是默认停用由用户打开？ -> A: 默认启用。
- [D-010] Q: PTC 等自定义工具执行器预设：与其它预设同样替换，还是跳过？ -> A: 同样替换。
- [D-008] Q: 本包对外子路径：`lite-bash-executor` 等只服务于旧简洁模式行为的入口是保留还是移除？ -> A: 移除导出，执行器模块改为内部实现。
- [D-006] Q: 新行是否允许配置：无配置，还是暴露引擎路径、工具名等选项？ -> A: 无配置，行只提供开关。
- [D-009] Q: 行清单口径：本包的功能行数、状态路由与 README 描述如何表述新行？ -> A: 不加入状态路由与前端，行在插件管理器单独开关；文档与元数据不陈述功能行数量。
- [D-011] Q: 替换后的 `bash` 用哪一份提示词与工具描述？ -> A: 保留简洁模式的精简文本：顶层工具描述用简洁模式的精简描述，系统提示词沿用简洁模式的短说明，不使用宿主 `bash` 的长描述。
- [D-012] Q: 替换后的 `bash` 是否继续向系统提示词注入 shell 说明？ -> A: 不注入。执行器不贡献环境说明段；Git Bash 与路径注意事项只写在工具 description。宿主 `tool:bash` 的退出码提示保留。

## Review Record

- [2026-12-02] | Decision: Waived | Scope: current full document | Open items: none | Risks: D-011 调整后重新确认；实现需在替换后改写工具描述，避免与宿主长描述并存
- [2026-12-03] | Decision: Waived | Scope: current full document | Open items: none | Risks: D-012 改为不注入提示词；描述写明 Git Bash 与路径注意事项，需真机确认提示词无 shell 段
- [2026-12-02] | Decision: Waived | Scope: current full document | Open items: none | Risks: 依赖宿主 `agent/created` 串行语义与会话作用域工具限制，需真机验证；每会话挂载宿主 `bash` 工具的实现方式待计划确定，失败只能告警不得阻断会话；移除 `lite-bash-executor` 子路径属破坏性变更；替换后请求缓存与工具面在每个会话变化
- [2026-12-02] | Decision: Waived | Scope: current full document | Open items: none | Risks: 用户要求直接实现、实机测试并自行合并 PR，跳过 plan 逐项审查与 tasks 门禁

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 任一预设在 Windows 上得到 bash 工具 (Priority: P1)

使用 Windows 的用户在任意预设的会话中看到 `bash` 工具，看不到 `pwsh` 工具。`bash` 由随本包安装的引擎执行，不依赖系统 PowerShell、Git for Windows、MSYS2、Cygwin 或 WSL。

**Why this priority**: 这是本次要求的核心。替换不再绑定某个预设，而是按会话实际提供的工具生效。

**Independent Test**: 在 Windows 上安装本包并启用新行，分别用标准、简洁模式等预设新建会话，检查每个会话的工具列表都只有 `bash`、没有 `pwsh`，并实际执行 POSIX 命令。

**Acceptance Scenarios**:

1. **Given** Windows 上本包已安装、新行启用且引擎校验通过，**When** 用任一预设新建会话，**Then** 工具列表包含 `bash`、不包含 `pwsh`。
2. **Given** 上述会话，**When** 调用 `bash` 执行含变量、管道、重定向与退出码的命令，**Then** 结果符合 POSIX bash 语义。
3. **Given** 上述会话，**When** 查看系统提示词，**Then** 含 bash 的 shell 环境说明段，不含 `pwsh` 工具说明。

---

### User Story 2 - 简洁模式回归标准模式规则 (Priority: P1)

简洁模式不再自带 Windows 专用 shell 逻辑：它在 Windows 上像标准模式一样声明 `pwsh`，由新行统一替换为 `bash`；在其它平台继续使用宿主 `bash`。简洁模式的工具数量、`read` 上限与行为提示词保持不变。

**Why this priority**: 用户明确要求从简洁模式去除 bash 的特殊处理，避免同一能力由两处实现。

**Independent Test**: 用简洁模式新建会话，在 Windows 上检查工具面为 `bash` 且仍为 16 个工具；停用新行后同一预设给出 `pwsh`；在其它平台检查使用宿主 `bash`。

**Acceptance Scenarios**:

1. **Given** Windows 且新行启用，**When** 新建简洁模式会话，**Then** 工具面为 16 个工具，shell 工具名为 `bash`。
2. **Given** Windows 且新行停用，**When** 新建简洁模式会话，**Then** shell 工具名为 `pwsh`。
3. **Given** 非 Windows 平台，**When** 新建简洁模式会话，**Then** shell 工具名为 `bash`，工具数量仍为 16 个。

---

### User Story 3 - 引擎不可用时保持 pwsh 并告警 (Priority: P1)

Windows 上引擎缺失、校验不通过或无法运行时，新行不替换：会话继续提供 `pwsh`，日志给出可诊断的 warning，会话照常可用。

**Why this priority**: 替换失败不能让模型面对不可用的 `bash`，也不能阻断会话创建。

**Independent Test**: 在隔离 profile 中移除或篡改引擎文件，新建会话，检查工具列表为 `pwsh`、没有 `bash`，日志出现 warning；恢复引擎并重启后变为 `bash`。

**Acceptance Scenarios**:

1. **Given** Windows 上引擎文件缺失或与校验记录不匹配，**When** 新建会话，**Then** 工具列表包含 `pwsh`、不包含 `bash`，会话可正常创建。
2. **Given** 同上，**When** 查看宿主日志，**Then** 出现一条包含引擎路径与失败原因的 warning。
3. **Given** 引擎恢复且校验通过，**When** 重启宿主并新建会话，**Then** 工具列表包含 `bash`、不包含 `pwsh`。

---

### User Story 4 - 停用新行即恢复 pwsh (Priority: P2)

用户停用新行后，会话回到宿主原本的 shell 工具：新会话给出 `pwsh`；已打开的会话在下一步不再看到 `bash`，工具面与系统提示词随之更新。

**Why this priority**: 替换属于可选行为，用户必须能一键回退。

**Independent Test**: 启用新行新建会话并调用 `bash`，停用新行后在同一会话请求工具列表并查看提示词，然后再新建会话对照。

**Acceptance Scenarios**:

1. **Given** 新行启用且会话已使用 `bash`，**When** 停用新行，**Then** 后续步骤的工具面只有 `pwsh`，提示词不再含 bash 环境说明段。
2. **Given** 新行停用，**When** 重新启用，**Then** 新会话与已打开会话恢复 `bash`。

---

### Edge Cases

- 预设本身已提供 `bash` 且没有 `pwsh`（如非 Windows 的预设）：新行不重复注册 `bash`，工具面保持不变。
- 预设声明了 `pwsh` 但会话作用域已注册同名私有工具：替换不覆盖会话私有工具。
- 引擎校验通过但首次调用失败：工具面不回退，返回执行错误。
- 杀毒软件隔离引擎、文件权限不足或引擎被替换：按引擎不可用处理，保持 `pwsh` 并告警。
- 会话处于 `read-only`、`workspace-write`、`danger-full-access` 三种权限模式之一：替换后的 `bash` 遵守 DSH 文件策略与沙箱升级提示。
- 后台任务与长输出：`run_in_background`、`timeoutMs` 与 spill 截断继续工作。
- 用户同时安装提供 `bash` 的其它插件：工具名冲突与挂载诊断。
- 会话在替换生效前已经产生工具调用记录：历史记录保持原样，仅后续步骤使用新工具面。
- 宿主升级导致引擎或 shell 服务契约漂移：测试失败并指出版本漂移点。
- 用户停用本行并在同一会话继续对话：下一步的工具面与提示词回到 `pwsh`。
- 宿主没有 `agent/created` 事件或事件不再串行等待：替换退化为下一步生效，测试报出契约漂移。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 本包 MUST 提供一个独立的功能行，默认启用，启用后在 Windows 上把会话可见的 `pwsh` 工具替换为 `bash` 工具。
- **FR-002**: 替换 MUST 按会话实际可见的工具生效，不依赖预设 id；任一预设只要提供 `pwsh`，其会话 MUST 得到同样的替换，含使用自定义工具执行器的预设。
- **FR-003**: 替换后的 `bash` MUST 由随本包安装的引擎执行，使用 POSIX bash 语义，不依赖系统 PowerShell、MSYS、Cygwin 或 WSL。
- **FR-004**: 替换后会话工具 MUST 不包含名为 `pwsh` 的工具；工具总数与替换前相同。
- **FR-005**: `bash` MUST 保留宿主 shell 工具的现有参数与结果契约，包括 `workdir`、`timeoutMs`、`run_in_background`、`description` 与沙箱拒绝标记。
- **FR-019**: 替换后的 `bash` 顶层描述 MUST 使用精简文本，写明命令由 Git Bash 执行，并包含 `workdir` 用原生 Windows 路径、命令内用 POSIX 路径与含空格路径加引号的注意事项。
- **FR-006**: 替换后会话的系统提示词 MUST NOT 注入 shell 环境说明段，也 MUST NOT 描述 `pwsh` 工具。
- **FR-007**: 引擎不可用时本行 MUST NOT 替换，会话 MUST 继续提供 `pwsh`，并输出一条包含引擎路径与失败原因的 warning。
- **FR-008**: 简洁模式的声明 MUST 与标准模式一致：Windows 声明 `pwsh`、其它平台声明 `bash`；简洁模式 MUST NOT 自带平台专用 shell 替换逻辑。
- **FR-009**: 简洁模式的工具数量、`read` 上限与行为提示词 MUST 保持不变。
- **FR-010**: 停用本行 MUST 在会话的后续步骤恢复 `pwsh` 工具面与对应提示词；启用 MUST 恢复 `bash`。
- **FR-011**: 非 Windows 平台的会话 MUST 保持原样：继续使用宿主 `bash`，本行不注册工具、不改提示词、不产生 warning。
- **FR-012**: 会话自身已注册同名私有工具时，本行 MUST 不覆盖该工具，也 MUST 不因此让会话创建失败。
- **FR-013**: 本行停用或本包卸载时，MUST 释放本行注册的全部工具与限制，宿主行为恢复原样。
- **FR-014**: 单元测试 MUST 覆盖替换条件、引擎两种状态、预设无关性、停用回退与文档同步；真机测试 MUST 覆盖 Windows 上标准与简洁模式的真实命令执行。
- **FR-015**: `README.md`、`docs/how-it-works.md`、`docs/known-risks.md`、locale 元数据、包描述与 CHANGELOG MUST 同步描述新行与简洁模式的新规则。
- **FR-016**: 本包 MUST 移除 `lite-bash-executor` 公开子路径；bash 执行器模块 MUST 只作为内部实现被新行使用。
- **FR-017**: 替换 MUST 在会话第一步之前生效：新建会话在首次装配工具与提示词时已得到 `bash`；启用本行时已打开的会话在下一步得到 `bash`。
- **FR-018**: `README.md`、包描述与 `locale/`、`rows/` 元数据 MUST NOT 陈述本包的功能行数量。

### Key Entities

- **替换行**: 本包新增的可开关功能行；启用后对每个提供 `pwsh` 的会话生效。
- **简洁模式预设（`lite`）**: 一个 agent preset 声明；shell 声明与标准模式相同，由替换行决定 Windows 上的实际 shell。
- **bash 工具**: 模型可见的 shell 工具，契约沿用宿主 `bash` 工具，由随包安装的引擎执行。
- **引擎**: 随本包安装的 bash 运行时，携带校验记录；校验结果决定是否替换。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Windows 上启用新行后，标准与简洁模式等任一预设会话的模型可见工具中 `bash` 出现 1 次、`pwsh` 出现 0 次；停用新行后反向成立。
- **SC-002**: Windows 会话中 `bash` 执行 POSIX 命令的成功率为 100%（覆盖变量、管道、重定向、`grep`、`sed`、退出码、子 shell）。
- **SC-003**: `workspace-write` 下工作区外写入被拒绝的比例为 100% 且结果带沙箱标记；`danger-full-access` 下同一写入成功。
- **SC-004**: 非 Windows 的会话工具面与提示词与改动前逐项一致，`pwsh` 出现 0 次。
- **SC-005**: 引擎不可用时，会话仍可新建并保留 `pwsh`，日志 warning 包含引擎路径与失败原因。
- **SC-006**: 停用新行后，已打开会话在下一步的工具面与提示词恢复为 `pwsh`，无需重启宿主。
- **SC-007**: 简洁模式会话的工具数量在三种状态下均为 16 个：新行启用且引擎正常、新行停用、非 Windows。

## Assumptions

- 目标平台为 Windows 10/11 x64；其它平台已由宿主提供 `bash`，本行不介入。
- 宿主版本与 `@deepseek-ai/dsh-agent` 对齐的 DSH 版本支持会话作用域工具注册与工具限制，并提供 `agent/created` 事件用于在首次装配前生效。
- 用户通过 DSH 插件管理器安装本包；安装环境允许下载 npm 依赖。
- 用户接受本包安装体积增加约 51 MB（引擎与工具链）。
- 引擎校验结果在宿主启动或本行启用时确定；修复引擎后需要重启宿主才能切换回 `bash`。
- 替换只改变 shell 工具，不影响会话权限模式、会话历史与其它工具。