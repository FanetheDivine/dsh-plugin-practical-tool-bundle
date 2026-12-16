# Feature Specification: 简洁模式系统提示词缺陷修复

**Feature Branch**: `fix/051-background-jobs-prompt`

**Created**: 2026-12-16

**Status**: Approved

**Input**: User description: "简洁模式提示词有 background job 这一段 但是我在你的系统提示词中没有看到；这是个 bug。还有一处重复说明：`Check the [exit code: N] marker on every bash result; investigate failures before moving on.` 由 tool:bash 注入，`Non-zero exits are reported as [exit code: N] markers; ...` 由 tool:pwsh 注入。第一句可以去除，Windows 上需要确认遵循 Windows 规则。"

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-16

- [D-001] Q: 修复覆盖范围：只覆盖简洁模式会话，还是覆盖全部可见 job 工具的普通会话？ -> A: 覆盖全部可见 job 工具的普通会话。依据：`039-job-background-wait` FR-002 规定本行不依赖预设 id，`job-background-wait` 按会话可见工具判定。
- [D-002] Q: 宿主缺少 `tool:jobs` 段时如何注入？ -> A: 保持替换 `tool:jobs` 段的设计，不新增段落。探索结论：宿主当前仍注册 `tool:jobs` 段，缺陷根因是宿主 `AssembleContext` 不再提供 `toolSet`，现有可见性判定恒为 false；修复改为按当前宿主装配契约读取可见工具，宿主段名或接口漂移时由测试暴露。
- [D-003] Q: 会话里已有另一段后台任务说明时如何收敛？ -> A: 只保留本包规则一种说法，替换宿主 `tool:jobs` 段文本，沿用 `039-job-background-wait` D-001 与 FR-005。
- [D-004] Q: 声明完整提示词的预设（如 `minimal`）是否维持不注入？ -> A: 维持原样，沿用 `039-job-background-wait` FR-010。
- [D-005] Q: Windows 上两段退出码说明保留哪一段？ -> A: 保留 `tool:pwsh` 段，移除 `tool:bash` 的 `Check the [exit code: N] marker on every bash result; investigate failures before moving on.` 句。依据：宿主 `@deepseek-ai/dsh-tool-pwsh` 段包含 Windows 被杀进程按 `[exit code: 1]` 结算且无信号标记的规则，宿主 Windows 子进程实现以 `signal: null` 与退出码上报目标退出，`tool:bash` 句只重复检查退出码。
- [D-006] Q: 退出码说明去重的生效范围？ -> A: 只在 `bash-instead-of-pwsh` 替换生效的 Windows 会话去除 `tool:bash` 重复句；非 Windows、替换行停用、引擎不可用或受限沙箱保持宿主原文。依据：只有替换生效的会话同时出现 `tool:bash` 与 `tool:pwsh` 两段。

## Review Record

- 2026-12-16 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主系统提示词装配契约与 `tool:jobs`、`tool:bash`、`tool:pwsh` 段纹理；Windows 被杀进程退出标记需真机验证。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 简洁模式会话出现后台任务等待规则 (Priority: P1)

用户在简洁模式新建会话，会话可见后台任务工具。发往模型的系统提示词包含本包的 `## Background jobs` 段，内容为统一的等待规则；会话里只有这一种后台任务说法。用户检查实际收到的系统提示词时能看到这一段。

**Why this priority**: 这是用户报告缺陷的直接修复结果，决定模型能否按统一规则使用后台任务。

**Independent Test**: 用简洁模式新建会话并发送一条消息，抓取实际发往模型的系统提示词，核对 `## Background jobs` 段全文与后台任务说法数量。

**Acceptance Scenarios**:

1. **Given** 简洁模式会话可见 `job_output`、`job_list`、`job_kill`，**When** 读取发往模型的系统提示词，**Then** 提示词包含 `## Background jobs` 标题与 5 条等待规则全文。
2. **Given** 同一会话，**When** 统计后台任务相关指引，**Then** 指引只有本包规则一种说法，宿主另一套后台任务措辞出现 0 次。
3. **Given** 启用本行后新建简洁模式会话，**When** 连续进行多轮对话，**Then** 每轮系统提示词都包含完整规则段，位置保持稳定。

---

### User Story 2 - Windows 会话只保留一套退出码说明 (Priority: P2)

Windows 上会话由 `bash-instead-of-pwsh` 把 `pwsh` 替换为 Git Bash 执行的 `bash`。系统提示词同时收到 `tool:bash` 与 `tool:pwsh` 的退出码说明，内容重复。修复后会话只保留一套说明，Windows 上被杀进程按 Windows 规则处理，`tool:bash` 注入的重复句不再出现。

**Why this priority**: 同一规则的两种措辞会让模型收到重复指引，且需要确保保留的说明符合 Windows 上工具的实际返回。

**Independent Test**: 在 Windows 的简洁模式会话中抓取实际系统提示词，搜索两段退出码说明，确认只剩一套且 Windows 规则保留。

**Acceptance Scenarios**:

1. **Given** Windows 且 `bash-instead-of-pwsh` 替换生效的简洁模式会话，**When** 读取系统提示词，**Then** `tool:bash` 注入的 `Check the [exit code: N] marker on every bash result; investigate failures before moving on.` 出现 0 次。
2. **Given** 同一会话，**When** 读取系统提示词中的退出码说明，**Then** 保留的说明覆盖非零退出与 Windows 被杀进程的处理，且只出现 1 套。
3. **Given** 非 Windows 平台、`bash-instead-of-pwsh` 停用或引擎不可用，**When** 读取系统提示词，**Then** 宿主 `tool:bash` 与 `tool:pwsh` 的原文保持原样。

---

### User Story 3 - 其他普通预设与自定义预设同样获得规则 (Priority: P2)

用户在标准模式、`ptc`、自建预设或宿主任务类会话中可见 job 工具。这些会话的系统提示词与简洁模式一致，包含本包等待规则；不可见 job 工具的会话保持原样。

**Why this priority**: 规则行按会话可见工具判定，不绑定预设 id；缺陷修复需要覆盖同一条行的全部生效路径。

**Independent Test**: 在多个预设与宿主任务会话中导出系统提示词，检查可见 job 工具的会话包含规则，不可见 job 工具的会话不含规则。

**Acceptance Scenarios**:

1. **Given** 某个普通预设或自建预设的会话可见 job 工具，**When** 读取系统提示词，**Then** 提示词包含 `## Background jobs` 规则段。
2. **Given** 某个会话不可见任何 job 工具，**When** 读取系统提示词，**Then** 不出现该规则段。
3. **Given** 宿主 `tool:jobs` 段存在且会话可见 job 工具，**When** 组装系统提示词，**Then** 该段文本被替换为规则，段落数量与位置保持不变。

---

### User Story 4 - 停用行与特殊预设保持原有边界 (Priority: P2)

用户停用「后台任务等待规范」功能行后，会话恢复宿主原文；启用后新会话与已打开会话恢复本包规则。声明完整提示词的预设保持逐字原样，job 工具的参数与执行行为保持不变。

**Why this priority**: 本行是可开关功能，修复缺陷不能破坏回退能力与既有边界。

**Independent Test**: 在简洁模式会话与完整提示词预设中分别启停本行，对比系统提示词与工具行为。

**Acceptance Scenarios**:

1. **Given** 本行启用，**When** 在插件管理器中停用，**Then** 已打开会话与新建会话恢复宿主后台任务原文。
2. **Given** 本行停用后重新启用，**When** 读取系统提示词，**Then** 新会话与已打开会话恢复本包规则。
3. **Given** 使用 `minimal` 等完整提示词预设，**When** 读取系统提示词，**Then** 提示词与改动前逐字一致。
4. **Given** 本行启用，**When** 调用 `job_output`、`job_list`、`job_kill` 或执行前台命令，**Then** 工具参数、结果与执行行为保持宿主原样。

### Edge Cases

- 宿主升级改了 `tool:jobs` 段名或装配上下文字段：规则替换失效，测试失败并指出版本漂移点。
- 会话同时存在宿主旧后台任务说明与本包规则：系统提示词只保留一种后台任务说法。
- 会话标题生成等不携带会话的旁路提示词装配：保持原文，不注入规则。
- 本行停用期间新建会话与重新启用后的已打开会话：两条路径都回到设计预期状态。
- 工作区说明或其他插件也包含后台任务指引：本行只处理自身负责的宿主段，不删除其他来源的内容。
- 宿主升级改了 `tool:bash` 或 `tool:pwsh` 的退出码文案或段名：测试失败并指出版本漂移点。
- `bash-instead-of-pwsh` 在受限沙箱模式、引擎不可用或替换失败时保留 `pwsh`：不执行退出码说明去重。
- 被杀进程的退出标记与保留的 Windows 说明不一致：测试失败并暴露宿主行为漂移。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 简洁模式会话可见任一 job 工具时，发往模型的系统提示词 MUST 包含 `## Background jobs` 段，标题与 5 条规则文本与 `JOB_WAIT_RULE` 一致。
- **FR-002**: 本行启用且会话可见 job 工具时，系统提示词中的后台任务指引 MUST 只有本包规则这一种说法，宿主或会话原有的另一套后台任务说明 MUST 被替换或移除。
- **FR-003**: 本行 MUST 按当前宿主的系统提示词装配契约判定会话可见 job 工具并替换 `tool:jobs` 段文本，不依赖宿主已移除的装配上下文字段；宿主契约变化 MUST 由测试暴露。
- **FR-004**: 规则注入 MUST 覆盖简洁模式与全部普通预设，包括宿主任务类会话与自建预设，判定依据为会话实际可见的 job 工具。
- **FR-005**: 会话不可见任何 job 工具时，本行 MUST 不注入规则。
- **FR-006**: 停用本行 MUST 让已打开会话与新建会话恢复宿主原文；重新启用 MUST 恢复本包规则。
- **FR-007**: 声明完整提示词的预设（如 `minimal`）MUST 保持逐字原样；不携带会话的旁路提示词装配 MUST 保持原文。
- **FR-008**: 本行 MUST NOT 改变 job 工具的参数、执行、结果、状态行与失败处理，也 MUST NOT 拦截或改写前台命令。
- **FR-009**: 本行 MUST NOT 删除其他插件或工作区对提示词的贡献。
- **FR-010**: 单元测试 MUST 覆盖可见性判定、重复说法收敛、宿主段缺失不新增段落、停用回退与完整提示词预设；真机测试 MUST 在简洁模式实际发出的系统提示词中验证规则全文与位置。
- **FR-011**: 受影响的文档与元数据 MUST 同步更新，包含 `docs/how-it-works.md`、`docs/known-risks.md`、`README.md` 与 `CHANGELOG.md` 中对应的归属条目。
- **FR-012**: Windows 上 `bash-instead-of-pwsh` 替换生效的会话中，系统提示词 MUST 只保留一套退出码说明，`tool:bash` 注入的 `Check the [exit code: N] marker on every bash result; investigate failures before moving on.` MUST 不出现。
- **FR-013**: 保留的退出码说明 MUST 为宿主 `tool:pwsh` 段的文本，覆盖非零退出与 Windows 被杀进程的处理，并与工具实际返回的退出标记一致。
- **FR-014**: 非 Windows 平台、替换行停用或替换未生效的会话 MUST 保持宿主 `tool:bash` 与 `tool:pwsh` 的退出码说明原文。
- **FR-015**: 单元测试 MUST 覆盖两段共存时的去重、Windows 规则保留、非替换与停用回退；真机测试 MUST 在 Windows 简洁模式实际发出的系统提示词中确认只剩一套退出码说明。

### Key Entities

- **后台任务等待规则段**：本包注入系统提示词的英文段落，标题为 `## Background jobs`，内容为统一等待规则。
- **简洁模式会话**：使用本包 `lite` 预设的会话，行为提示词来自 `codex-behavior` 五段约束。
- **可见 job 工具**：会话工具集中出现 `job_output`、`job_list`、`job_kill` 中任一个。
- **宿主后台任务提示**：宿主或会话提示词模板自带的后台任务说明，可能表现为 `tool:jobs` 段或普通规则文本。
- **退出码说明**：`tool:bash` 与 `tool:pwsh` 注入系统提示词的退出码规则文本，替换生效的 Windows 会话中两段同时出现。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 简洁模式新会话发往模型的系统提示词中，`## Background jobs` 段出现次数为 1，5 条规则与 `JOB_WAIT_RULE` 逐字一致。
- **SC-002**: 启用本行的可见 job 工具会话中，后台任务指引只出现 1 种说法，宿主另一套后台任务措辞出现 0 次。
- **SC-003**: 在标准模式、`ptc`、自建预设与宿主任务类会话中验证可见 job 工具的会话，规则出现比例为 100%；不可见 job 工具的会话中规则出现 0 次。
- **SC-004**: 停用本行后，已打开会话与新建会话的系统提示词与未安装本包的对照会话逐字一致。
- **SC-005**: 在真实 DSH 宿主中抓取请求，实际发往模型的简洁模式系统提示词包含规则全文，且浏览器控制台无新增报错。
- **SC-006**: `minimal` 等完整提示词预设的系统提示词与改动前逐字一致；job 工具参数与返回在启用前后逐项一致。
- **SC-007**: Windows 替换生效的会话实际发出的系统提示词中，`tool:bash` 的退出码句出现 0 次，保留的退出码说明出现 1 次。
- **SC-008**: 非 Windows 会话与停用替换行后的 Windows 会话，系统提示词与改动前逐字一致。
- **SC-009**: Windows 上被杀进程与非零退出场景中，系统提示词保留的退出码说明与工具实际返回的标记一致。

## Assumptions

- job 工具名固定为 `job_output`、`job_list`、`job_kill`，后台启动参数为 `run_in_background`。
- 宿主系统提示词装配向本行提供会话作用域；当前版本不再提供 `toolSet` 字段，可见工具需从宿主当前接口读取。
- 规则文本沿用当前静态英文 `JOB_WAIT_RULE`，段落标题沿用 `## Background jobs`。
- 用户报告的复现会话属于可见 job 工具的普通会话。
- 宿主 `tool:jobs` 段由 `dsh-tool-jobs` 注册；`bash-instead-of-pwsh` 生效的 Windows 会话同时收到 `tool:bash` 与 `tool:pwsh` 的退出码说明。
- 第二处缺陷已由用户并入本规格，两处均属于简洁模式系统提示词缺陷。
