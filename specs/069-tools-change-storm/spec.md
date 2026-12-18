# Feature Specification: 合并优化 Agent 工具行并消除工具变更事件风暴

**Feature Branch**: `fix/069-tools-change-storm`

**Created**: 2026-12-18

**Status**: Approved

**Input**: User description: "慢的根因不是磁盘或持久化，而是 dsh-plugin-practical-tool-bundle 2.0.19 中三行工具插件在 tools/change 上形成的跨插件事件风暴：bash-instead-of-pwsh、slim-tool-schema、job-background-wait 三行都监听全局 tools/change，每次事件都会遍历全部活跃 Agent 做全量重同步；而它们在重同步时又通过 tools.register() / dispose 注册、释放作用域“影子工具”，这会再次同步发出全局 tools/change，需要靠各自的 syncing 锁避免自递归，但锁挡不住另外两行插件。于是：tools/change → A 全量同步 → 注册/释放影子 → 发出大量 tools/change → B/C 全量同步 → 再发事件 → … 创建会话时挂载 lite 预设注册一批工具，会集中触发这些事件，导致 O(活跃 Agent 数 × 事件数) 的 CPU 计算并阻塞 Host 事件循环。另：三行直接合并为一行，叫做“优化Agent工具”，README 一样改为无序列表，把三个行的开关做成新行配置的三个选项。"

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-18

- [D-001] Q: 新行内的三个工具功能是否共用宿主级协调机制，统一合批外部 `tools/change` 并屏蔽各自影子写入产生的事件？ -> A: 共用。批次内每项能力最多同步一次，影子写入不触发任何能力。
- [D-002] Q: 新行的行 id 与导出子路径是否使用 `agent-tools`，英文标题使用 `Agent tool optimizations`？ -> A: 使用 `agent-tools`；中文标题「优化Agent工具」，英文标题 `Agent tool optimizations`。
- [D-003] Q: 新行三个配置选项的键名与默认值是否定为 `slimToolSchema`、`jobBackgroundWait`、`bashInsteadOfPwsh`，默认全部开启？ -> A: 采用上述键名，默认全部开启。
- [D-004] Q: 原 `bash-instead-of-pwsh` 行的可选 `bashPath` 配置如何保留？ -> A: 作为新行配置的可选字段 `bashPath` 保留，并在同一配置面板提供文本输入。
- [D-005] Q: 三个开关是否通过新行在 Plugins 页的配置面板以三个原生开关呈现，保存后持久化到 profile 并热重载新行？ -> A: 是，使用宿主配置表单与 `Switch` 控件呈现，保存后持久化到 profile 并热重载。
- [D-006] Q: README 改为无序列表的范围是什么？ -> A: 把原三节合并为「优化Agent工具」一节，并以无序列表列出三个选项，其余功能章节保持不变。
- [D-007] Q: 原三行的独立行声明、导出子路径、行元数据与构建入口是否全部移除？ -> A: 全部移除。
- [D-008] Q: 是否批准当前完整规格？ -> A: 批准。
- [D-009] Q: 插件内探针以什么形式暴露给实机测试？ -> A: 协调器与三个能力记录有界计数器，经根行认证路由 `GET /api/dsh-practical-tools/agent-tools/probe` 返回快照；重置与真实工具写入压力动作仅在 `DSH_PRACTICAL_TOOLS_PROBE=1` 时开放 POST。
- [D-010] Q: 实机测试结束后是否清理现场？ -> A: 保留 profile 目录、结果文件、截图、请求日志与运行中的 GUI 进程，便于直接复查。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主 `tools.register`/释放函数与 `tools.restrict` 同步发出 `tools/change`；配置面板依赖宿主 `configForms`、`SettingsFormModel` 与 `Switch` 组件；合并后旧三行入口全部移除，已有 profile 中旧行条目需由用户停用或清理。
- 2026-12-18 | Decision: Approved | Scope: appended real-device probe story | Open items: none | Risks: 探针路由与压力动作依赖宿主 Agent 作用域工具注册接口；实机结果依赖本机 Git Bash 探针与 profile 配置。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 合并为「优化Agent工具」单一功能行 (Priority: P1)

用户在 Plugins 页只看到一个名为「优化Agent工具」的功能行。该行配置提供三个开关，分别控制精简工具 Schema、后台任务等待规范与 pwsh 替换为 bash 三个能力，默认全部开启。每个开关可独立关闭或重新开启，关闭后对应能力立即释放资源，重新开启后对已有与新建会话重新生效。

**Why this priority**: 用户明确要求把三个独立行与开关合并为一个可配置功能行，减少插件页行数与开关分散。

**Independent Test**: 安装后在 Plugins 页确认只存在一个「优化Agent工具」行，打开配置页可分别切换三个选项并保存，逐项确认对应行为生效或恢复。

**Acceptance Scenarios**:

1. **Given** 插件默认配置安装完成，**When** 打开 Plugins 页查看功能行，**Then** 只存在「优化Agent工具」一行，三个原独立行不再出现。
2. **Given** 新行三个配置选项均为默认开启，**When** 创建原生与 PTC 会话，**Then** 三个能力的行为与合并前开启三行时一致。
3. **Given** 用户在配置页关闭「精简工具 Schema」开关并保存，**When** 配置热重载完成，**Then** 会话恢复原始工具 Schema，其余两个能力保持生效。
4. **Given** 用户重新开启已关闭的开关并保存，**When** 配置热重载完成，**Then** 该能力对已有和后续新建会话重新生效。
5. **Given** 用户在所有开关关闭时使用插件，**When** 排除插件未启用的影响，**Then** 会话行为保持宿主默认且不产生额外工具监听或影子注册。

---

### User Story 2 - 工具批量变更不再引发跨功能事件风暴 (Priority: P1)

用户在创建会话或预设挂载一批工具时，宿主发出多次 `tools/change`。合并后的三个工具能力只在事件批次结束时各自对活跃 Agent 同步一次，影子工具的注册与释放不会再次唤醒其他能力或自身，Host 事件循环保持响应。

**Why this priority**: 直接消除阻塞 Host 的 CPU 风暴，是本次修复的核心技术目标。

**Independent Test**: 在同一宿主启用新行三个能力并模拟预设批量注册工具，统计每项能力全量同步次数与影子写入引发的事件数，确认同步次数受批次上限约束且事件不再形成回环。

**Acceptance Scenarios**:

1. **Given** 三个能力已启用且存在多个活跃 Agent，**When** 宿主在同一轮同步代码中连续发出多次 `tools/change`，**Then** 每项能力只对活跃 Agent 执行一次全量同步。
2. **Given** 任意能力在同步中注册或释放影子工具，**When** 该写入让宿主同步发出 `tools/change`，**Then** 三个能力都不因该事件启动新的同步。
3. **Given** 三个能力同时启用且宿主存在多个活跃 Agent，**When** 创建会话并挂载简洁模式预设注册一批工具，**Then** 同步总次数与活跃 Agent 数呈线性关系，且不随工具注册数量成倍增长。

---

### User Story 3 - 合批与屏蔽保持既有同步能力 (Priority: P2)

外部工具真正热更新、Agent 创建或销毁、沙箱模式切换以及新行停用或重新启用时，三个能力的影子工具与提示词行为仍按原有语义更新和清理。

**Why this priority**: 消除风暴不能破坏工具热更新、会话生命周期与卸载恢复能力。

**Independent Test**: 依次触发热更新、Agent 生命周期事件、沙箱模式切换与插件卸载，检查影子定义、装饰结果与释放恢复均符合现有行为。

**Acceptance Scenarios**:

1. **Given** 底层工具定义在事件前被替换，**When** 外部 `tools/change` 批次完成合批刷新，**Then** 新工具定义被三个能力重新读取，影子与装饰更新到最新内容。
2. **Given** 能力正在执行影子同步或影子注册，**When** 宿主发出属于该写入的 `tools/change`，**Then** 该事件被忽略且同一轮中正常的外部变更仍在批次结束时刷新。
3. **Given** 某个 Agent 创建或销毁，**When** 对应生命周期事件触发，**Then** 该 Agent 的影子立即建立或释放，与批量工具变更合批互不干扰。
4. **Given** 新行被停用，**When** 卸载清理执行，**Then** 三个能力释放全部影子并移除对 `tools/change` 的监听，其余宿主行为正常。

---

### User Story 4 - README 与机制文档同步 (Priority: P3)

用户阅读 README 时看到「优化Agent工具」一节，以无序列表说明三个配置选项。维护者查阅工作机制与已知风险文档时，能读到新行的三个选项、共享协调机制以及它对宿主事件语义的依赖。

**Why this priority**: 文档需要反映合并后的功能结构与当前实现，避免后续维护误解。

**Independent Test**: 对照 `README.md`、`docs/how-it-works.md`、`docs/known-risks.md` 与新行实现及元数据，确认描述一致且无旧三行残留。

**Acceptance Scenarios**:

1. **Given** 用户阅读 README，**When** 查看合并后的功能说明，**Then** 只看到「优化Agent工具」一节并以无序列表列出三个功能选项。
2. **Given** 维护者阅读 `docs/how-it-works.md`，**When** 查看新行说明，**Then** 能确认三个能力的同步时点与共享合批、自写入屏蔽机制。
3. **Given** 维护者阅读 `docs/known-risks.md`，**When** 核对宿主依赖，**Then** 能看到对宿主同步触发 `tools/change` 语义与三个能力宿主接口的依赖说明。

---


---

### User Story 5 - 真实宿主探针与实机回归验证 (Priority: P1)

维护者在真实 DSH 宿主中开启探针后，可以读取协调器合批、屏蔽、各能力同步次数与耗时，以及三个能力真实副作用计数。实机驱动通过真实会话与 Agent 作用域工具注册批次复现事件风暴场景，确认批次只刷新一次、没有跨能力回环、既有路由与界面功能全部通过，并保留现场供复查。

**Why this priority**: 单元测试使用模拟上下文，需要在真实宿主上证明性能修复与合并行行为成立，同时保证原有功能没有回归。

**Independent Test**: 在真实宿主安装当前检出，启动 profile，运行后端与浏览器实机驱动；读取探针快照并执行真实工具注册压力动作，确认刷新次数、同步次数、耗时阈值与功能计数满足断言，同时既有的 A、B、C 类用例全部通过。

**Acceptance Scenarios**:

1. **Given** 插件在真实宿主激活且存在活跃 Agent，**When** 读取探针快照，**Then** 返回活跃监听数、收到与屏蔽的 `tools/change` 次数、批次数、每能力同步次数、刷新与同步耗时、错误数以及三个能力的副作用计数。
2. **Given** `DSH_PRACTICAL_TOOLS_PROBE=1` 且 profile 中存在活跃 Agent，**When** 执行真实工具注册与释放压力动作 N 轮，**Then** 同一轮事件只触发一次合批刷新，每项启用能力只同步一次，错误数为零，耗时低于阈值。
3. **Given** 使用 mock provider 的实机 profile，**When** 运行后端与浏览器驱动，**Then** 根行与九行启用、旧三行不存在、状态路由返回九个布尔值且 `agentTools` 为 true、所有既有路由与界面用例通过、配置面板可打开并显示三个开关与路径输入。
4. **Given** 实机测试完成，**When** 检查现场，**Then** profile 目录、`results.json`、`browser-results.json`、截图、请求日志、GUI 日志与运行中的 GUI 进程全部保留。

### Edge Cases

- 一批同步 `tools/change` 中夹杂能力自身的影子写入事件时，自身写入被忽略，其余变更在批次结束后统一刷新一次。
- 合批刷新尚未执行时新行被停用或某选项被关闭，待执行刷新不再调用已停用的能力。
- 同一进程内存在多个宿主实例或测试上下文时，各宿主的协调状态互不串扰。
- `agent/created`、`agent/disposed` 与沙箱模式切换与待执行的 `tools/change` 批次交错时，最终状态保持一致，且不产生重复挂载或重复影子。
- 能力在自身同步期间再次收到外部工具变更时，不丢失该变更的刷新机会，也不形成新的无限回环。
- 一次全量同步遍历多个 Agent 时，某个 Agent 跳过或失败不影响其余 Agent 的同步。
- 配置中只设置部分开关或 `bashPath` 时，缺失字段按默认值处理；非法字段类型不破坏其余已启用能力。
- 非 Windows 平台开启 pwsh 替换开关时保持原有直接返回不挂载行为。
- 探针 GET 路由在宿主尚不可用或无协调状态时返回 `available: false` 与 `probe: null`，不影响插件状态。
- 压力动作在没有活跃 Agent、参数非法或已有压力动作运行时返回明确错误且不残留临时工具。
- 探针动作开关未开启时 POST 被拒绝，插件计数与协调状态不受影响。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 三个工具能力监听 `tools/change` 时 MUST 共用宿主级协调机制；同一轮同步代码中连续出现的多次 `tools/change` MUST 合批为每项能力最多一次全量同步。
- **FR-002**: 三个能力在注册、释放影子工具或调整工具限制期间同步发出的 `tools/change` MUST 被自身与其他能力共同忽略，不得触发任意能力的重同步。
- **FR-003**: 合批刷新 MUST 在事件批次结束后的微任务中执行，使宿主其他 `tools/change` 监听者保持原有同步通知语义。
- **FR-004**: 外部工具真实变更 MUST 在合批刷新时被三个能力重新读取并反映到影子定义、工具描述装饰与提示词行为。
- **FR-005**: 三个能力的 `agent/created`、`agent/disposed` 与沙箱模式切换处理 MUST 保持原有立即生效语义，且其影子写入不触发其他能力重同步。
- **FR-006**: 新行停用或卸载时 MUST 释放全部三个能力的影子、工具限制、提示词监听与 `tools/change` 监听，其余行继续接收后续事件。
- **FR-007**: 协调状态 MUST 按宿主实例隔离，多宿主或多测试上下文之间不共享订阅、合批状态与屏蔽深度。
- **FR-008**: 三个能力各自现有的防重入守卫 MUST 保留，与共用协调机制共同保证同步不递归。
- **FR-009**: 机制与风险文档 MUST 描述共享的 `tools/change` 合批与自写入屏蔽机制，并记录对宿主同步发出 `tools/change` 语义的依赖。
- **FR-010**: 测试 MUST 覆盖合批、自写入屏蔽、同时启用三个能力时的同步次数上限、热更新刷新、卸载清理与多宿主隔离。
- **FR-011**: `bash-instead-of-pwsh`、`slim-tool-schema` 与 `job-background-wait` 三个独立功能行 MUST 合并为一个名为「优化Agent工具」的功能行；原三行 MUST 不再出现在插件行声明、包导出、行元数据与构建入口中。
- **FR-012**: 新行配置 MUST 提供三个布尔选项分别控制精简工具 Schema、后台任务等待规范与 pwsh 替换为 bash，默认值均为开启。
- **FR-013**: 新行配置 MUST 保留原 pwsh 替换能力的自定义 Git Bash 路径配置能力，缺省时沿用自动探测。
- **FR-014**: 用户在配置面板修改任一选项并保存后 MUST 持久化到当前 profile，新行热重载后按新配置重新装配三个能力。
- **FR-015**: 关闭任一选项 MUST 立即释放该能力持有的监听、影子、工具限制与装饰，并保持其他已启用能力不受影响；重新开启 MUST 对已有与后续新建 Agent 生效。
- **FR-016**: Plugins 页的新行配置页 MUST 使用 DSH 原生表单与开关控件呈现三个选项与自定义路径输入，并显示保存状态与只读或不可用提示。
- **FR-017**: `README.md` MUST 用「优化Agent工具」一节与无序列表说明三个选项，移除原三节的独立描述；行元数据、开发文档与测试清单 MUST 同步到新结构与包导出。
- **FR-018**: 新行的本地化元数据 MUST 提供中英文标题与描述，中文标题为「优化Agent工具」，英文标题符合英文 sentence case 规范。
- **FR-019**: 插件 MUST 在协调器中维护有界运行时探针，记录收到的 `tools/change` 次数、屏蔽次数、安排与完成的批次数、活跃监听数、监听调用次数、每能力同步次数、刷新与同步总耗时及最大耗时、错误数与最近刷新时间；记录三个能力的真实副作用计数，包括精简工具影子注册与释放、`job_output` 影子注册与释放以及 pwsh 替换挂载、卸载与装饰；探针不得保存无界集合或会话正文。
- **FR-020**: 根行 MUST 注册 `GET /api/dsh-practical-tools/agent-tools/probe`，返回 `ok`、`available` 与只读探针快照；GET 请求不改变任何计数或协调状态。
- **FR-021**: 当环境变量 `DSH_PRACTICAL_TOOLS_PROBE` 为 `1` 时，`POST /api/dsh-practical-tools/agent-tools/probe` MUST 支持 `reset` 与 `stress` 动作；`stress` 在接受 `iterations` 参数后通过活跃 Agent 作用域工具注册与释放执行真实 `tools/change` 批次并在响应前清理临时工具；开关未开启时 MUST 返回 403，无活跃 Agent 或并发压力动作时 MUST 返回 409，参数非法时 MUST 返回 400。
- **FR-022**: 实机测试驱动 MUST 更新为校验 `agent-tools` 行、九个状态路由键、配置面板、探针快照与压力动作结果，同时保留全部既有 A、B、C 类用例；压力断言 MUST 覆盖单次合批刷新、每开启能力一次同步、屏蔽事件存在、零错误、耗时阈值与三个能力真实副作用计数。
- **FR-023**: 实机测试 MUST 使用真实 DSH 宿主与 mock provider 完成一次会话创建与模型回合，以触发真实 Agent 创建和工具装配；驱动 MUST 把报告写入 profile 目录。
- **FR-024**: 实机测试完成后 MUST 保留 profile 目录、`results.json`、`browser-results.json`、截图、请求日志、GUI 日志与运行中的 GUI 进程，并在最终报告给出路径、进程号与访问地址来源。

### Key Entities

- **优化Agent工具行**：合并后的唯一宿主功能行，携带三个布尔开关与可选自定义 Git Bash 路径配置。
- **工具变更协调状态**：按宿主隔离的订阅集合、合批待刷新标记与自写入屏蔽深度。
- **三个工具能力**：精简工具 Schema、后台任务等待规范与 pwsh 替换为 bash，各自持有影子或装饰状态并参与共用协调。
- **影子工具**：三个能力在 Agent 作用域注册或释放的覆盖定义，其写入会同步产生 `tools/change`。
- **工具变更探针**：按宿主 `agents` 服务隔离的有界计数快照，包含协调事件、刷新耗时、每能力同步与真实副作用计数。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 一次同步批次包含 M 次 `tools/change` 且存在 N 个活跃 Agent 时，三个能力合计全量同步次数为 3，而非随 M 增长；同步总工作量与 M 无关。
- **SC-002**: 任意能力完成一次影子同步所产生的 `tools/change` 不再引起自身或同伴的额外同步，事件回环次数为 0。
- **SC-003**: Plugins 页只显示一个「优化Agent工具」功能行，三个原行不再出现，三个配置开关可独立控制对应能力并持久化生效。
- **SC-004**: 外部工具热更新、Agent 创建与销毁、沙箱模式切换、开关切换与行停用恢复相关测试全部通过，行为无回归。
- **SC-005**: 新增测试可复现并验证批量注册场景下不出现事件风暴与重复同步，并覆盖合并后行配置的默认值与开关语义。
- **SC-006**: 仓库中不再存在三个旧独立行的构建入口、导出声明与元数据目录，README 与文档描述新行。
- **SC-007**: 真实宿主压力动作执行 N 轮注册与释放后，批次数增加 1，每项启用能力同步次数各增加 1，收到的 `tools/change` 至少为 2N，屏蔽事件大于 0，错误数为 0，单次刷新最大耗时低于 250ms，单次同步最大耗时低于 200ms。
- **SC-008**: 在 DSH `0.3.0-rc.2` 真实宿主中，后端驱动与浏览器驱动全部通过，根行与九行激活，状态路由九个键均为布尔值且 `agentTools` 为 true，旧三行不在 loader，既有路由、悬停、手机、文件栏与配置面板用例无回归。
- **SC-009**: 实机测试现场保留在 profile 目录，含 `results.json`、`browser-results.json`、`report.md`、截图、`requests.jsonl` 与 GUI 日志，GUI 进程保持运行并可据日志中的地址与 token 复查。
- **SC-010**: 探针动作开关未开启时 POST 被拒绝且不改变探针计数，GET 快照只包含计数、耗时、时间戳与能力名。

## Assumptions

- 宿主 `tools.register()` 与释放函数在调用栈内同步发出 `tools/change`，三个能力依赖该语义完成工具可见性更新。
- 宿主其他组件仍可在 `tools/change` 事件中同步读取最新工具定义；协调机制只影响本行三个能力自身的监听与重同步时机。
- 真实宿主端到端验证使用仓库内 `real-device-test` 脚本，探针压力动作只在 `DSH_PRACTICAL_TOOLS_PROBE=1` 时开放。
- 合并后的新行由同一模块装配三个能力，默认配置保持三个能力全部开启。
