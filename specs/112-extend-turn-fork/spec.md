# Feature Specification: 拓展「体验优化」中的 Turn Fork 能力

**Feature Branch**: `feat/112-extend-turn-fork`

**Created**: 2026-12-26

**Status**: Draft

**Input**: User description: "当前 DSH 只允许在正常结束的 turn 后面 Fork。希望拓展这个功能，放到「体验优化」里面。"

## Clarifications

### Session 2026-12-26

- Q: 拓展哪些 Turn 状态及 Fork 入口位置？ → A: 把现有的所有 Fork Icon 都变成正常可用即可；沿用 DSH 设置 Fork 的位置，不进行增删。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 让所有已有的 Turn Fork 按钮均正常可用 (Priority: P1)

在「体验优化」中启用拓展 Turn Fork 后，DSH 对话中原本因非正常结束或尾部状态限制而被置灰禁用的所有 Fork 按钮（包括但不限于报错结束、手动停止、崩溃中断、文本回复后附带工具调用或重试的 Turn 尾部 Fork 按钮）全部变为正常可点击状态；悬停提示与无障碍属性同步恢复为可用分支提示，点击后成功以该 Turn 末尾有效事件截断并创建、打开子会话。整个过程严格沿用 DSH 原有的 Fork 按钮位置，不新增也不删除任何入口。

**Why this priority**: 解决用户在非正常结束或工具后续步骤后无法点击已有 Fork 按钮的核心痛点，同时保持界面零额外侵扰。

**Independent Test**: 独立验证截断边界解析纯函数与覆盖逻辑，并在隔离真实 DSH 宿主中验证报错、停止、文本后工具调用及崩溃中断等场景下已有 Fork 按钮的可用性与分支跳转结果。

**Acceptance Scenarios**:

1. **Given** 对话存在已渲染 Fork 按钮但被原生置灰禁用的 Turn（例如以 `error`、`aborted`、`interrupted` 结束，或文本回复后附带工具调用/重试/报错行），且「体验优化」中的拓展 Fork 开关开启，**When** 用户查看或悬停该 Turn 尾部的操作栏，**Then** `[Real-Device: DSH]` 该 Fork 按钮处于正常可点击状态（非 `data-unavailable` / `aria-disabled`），悬停显示分支提示，且对话中不新增或删除任何其他 Fork 按钮位置。
2. **Given** 用户点击上述原本被禁用的任意已有 Fork 按钮，**When** 前端计算该 Turn 的截断边界 `atSeq` 并发起分支请求，**Then** `[Unit: Function I/O]` 边界解析函数对普通已落盘结束 Turn 返回其 `turn/end` 序列号，对冷读崩溃中断（`interrupted`）且末尾 `turn/end` 为内存合成事件的 Turn 返回该 Turn 内最后一个已落盘事件序列号；`[Real-Device: DSH]` 宿主成功创建并打开包含截止该轮次上下文的子会话。
3. **Given** 某 Turn 已正常结束且原有逻辑已允许 Fork，**When** 启用本能力，**Then** `[Real-Device: DSH]` 原有复制、朗读/反馈扩展按钮、时间显示、Token 用量面板、操作栏显隐时机（`always` / `hover`）与分支跳转行为保持完全一致。

---

### User Story 2 - 「体验优化」独立开关控制与热装卸 (Priority: P1)

用户可在 Plugins 页展开「DSH 实用工具组合包」→「体验优化」配置面板，通过新增的独立开关启停拓展 Turn Fork 能力，保存后实时生效且不影响「体验优化」内其他能力。

**Why this priority**: 需求明确指定将该能力归入「体验优化」行，需要符合本包既有开关规范、状态路由与实时热装卸机制。

**Independent Test**: 分别测试配置规范化、状态路由、配置面板草稿与差异写入计算，以及在隔离真实 DSH 宿主中关闭和重新开启开关后已有 Fork 按钮的可用性恢复与切换。

**Acceptance Scenarios**:

1. **Given** 「体验优化」行处于默认配置或缺失该字段，**When** 后端解析配置与状态路由，**Then** `[Unit: Function I/O]` 该开关默认解析为 `true`，状态路由返回对应前端能力可用。
2. **Given** 用户在「体验优化」配置面板将该开关设为 `false` 并保存，**When** 前端状态刷新，**Then** `[Real-Device: DSH]` 插件卸下对 Turn 尾部 Fork 的扩展覆盖，DSH 恢复原生将非正常结束 Turn 的 Fork 按钮置灰禁用的行为，且同行的其他能力保持正常工作。

---

### Edge Cases

- 权限受限（`useAccess('session/fork') === false`）时，保持宿主行为隐藏 Fork 按钮，不越权展示。
- 宿主原生未渲染 Fork 按钮的位置（例如 `closing === null` 的无文本 Turn、运行中 Turn、用户消息气泡），严格沿用 DSH 原样，不额外插入 Fork 按钮。
- 冷读崩溃中断 Turn 的 `turn/end` 与合成收尾事件尚未落盘（`seq >= persistedEventCount`）时，必须跳过内存合成事件并取最后一个已落盘事件序列号作为截断边界，或避免触发 `session/fork-unavailable` 报错。
- 同一 Turn 内包含多个步骤、报错节点（`turn-error`）、上限提示（`turn-max-tokens`）、工具调用（`tool-call`）或重试记录（`model-retry`）时，只要该 Turn 存在 DSH 渲染的 Fork 按钮，该按钮即保持正常可用。
- 在「体验优化」行整行停用或该子开关关闭时，完整卸载前端槽位注册并还原宿主原组件的渲染，无控制台报错与残留状态。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 「体验优化」行 `experience-optimization` MUST 新增一个默认开启（`default(true)`）且支持热更新（`.volatile()`）的布尔配置开关，并在 `plugins.row.config` 配置面板提供中英文开关标签与说明。
- **FR-002**: 根行状态路由 `GET /api/dsh-practical-tools/status` MUST 返回该新开关的有效可用状态，供前端按需加载与热装卸对应能力。
- **FR-003**: 开启该能力且当前会话具备 `session/fork` 权限时，前端 MUST 使 DSH 已在 Turn 尾部渲染的全部 Fork 按钮保持可用（不再因 `branchUnavailable` 或 `hasLaterChatNode` 置灰禁用），同时不新增或删减任何 Fork 按钮位置。
- **FR-004**: 点击 Turn 尾部 Fork 按钮时，系统 MUST 解析该 Turn 可被宿主接受的已落盘截断边界 `atSeq`（兼容普通已结束 Turn 与冷读内存合成的 `interrupted` Turn），成功创建并打开新会话。
- **FR-005**: 关闭该开关或停用「体验优化」行时，前端 MUST 完整卸载槽位覆盖并恢复 DSH 原生渲染与禁用行为，且不得影响复制、反馈、朗读、用量面板、尾卡片等原有功能。
- **FR-006**: 同步更新 `src/client/locales.ts` 中英文字典、`README.md` 与 `docs/how-it-works.md`（按宪章原则 III 保持单一事实源与文案规范）。

### Key Entities

- **Turn Fork 边界 (`atSeq`)**：从源会话已落盘事件中解析出的截断序列号，传给宿主分支接口以创建继承上下文并自动闭合未完成 Turn 的子会话。
- **拓展 Turn Fork 开关**：隶属 `experience-optimization` 行的可热更新布尔开关，控制对应前端分包的按需装卸。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 在「体验优化」开启该开关后，对话中所有原本由 DSH 渲染但被禁用的 Fork 按钮均变为正常可用，点击后可成功创建并打开子会话，且界面上不增减任何 Fork 位置。
- **SC-002**: 关闭该开关后立即恢复 DSH 原生 Fork 禁用行为，且「体验优化」其余开关对应的能力不受影响。
- **SC-003**: `pnpm format && pnpm run full-check` 以退出码 `0` 通过，覆盖纯 Node 函数边界单测、类型检查、lint、构建与打包校验。
- **SC-004**: 隔离真实 DSH 宿主实机端到端测试全部通过且页面控制台报错数为 `0`。

## Assumptions

- 延续「体验优化」其余开关的命名与默认策略：新开关默认开启（`true`），用户可在 Plugins 页配置面板中随时关闭并点击保存实时生效。
- DSH 仅在 `TurnTailNodeView`（`closing !== null` 且具备 `session/fork` 权限）渲染 Fork 按钮，本特性严格沿用该位置，不在其他位置增删 Fork 按钮。
- Fork 创建子会话、自动编号标题、跳转打开子会话与未闭合 Turn 的 `forked` 闭合逻辑复用 DSH 宿主既有接口，不修改宿主持久化格式。
