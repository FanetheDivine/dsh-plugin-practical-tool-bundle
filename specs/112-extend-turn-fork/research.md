# Research: 拓展「体验优化」中的 Turn Fork 能力

## Repository Findings

- 「体验优化」功能行定义在 `src/experience-optimization/index.ts` 与 `src/experience-optimization.ts`，通过 `@deepseek-ai/schemastery` 的 `Config` schema 暴露 `.default(true).volatile()` 布尔开关，并在 `loader/volatile-update` 时串行热切换后端子插件。
- 前端配置面板位于 `src/client/experience-optimization.tsx`，通过 `plugins.row.config` 槽位挂载 DSH 原生 `Switch` 与 `Button`，保存后派发 `ROW_STATUS_REFRESH_EVENT`（`src/rows.ts`）通知 `src/client/status.ts` 立即重查 `GET /api/dsh-practical-tools/status`。
- `src/row-status.ts` 从 `loader.entries()` 与 `effectiveConfig` / `options.config` 读取各开关有效状态，缺省或非法布尔值回落为 `true`；`src/client/status.ts` 根据状态按需加载并装卸前端分包与独立 Cordis fiber。
- 宿主 `@deepseek-ai/dsh-client-ui-chat`（版本 `0.4.0-alpha.1`）中仅有一处界面渲染 Fork 图标按钮（`IconBranchOutlineRegular`）：
  - `TurnTailNodeView`（`chat/TurnTailNodeView.tsx`）在 `conversation.chat.node` 槽位以 `key: 'turn-tail'` 注册（声明子槽位 `conversation.chat.turnTail` 与 `conversation.chat.assistant-actions`，并注入 `performanceUsage`）。
  - 当 `closing === null` 时 `TurnTailNodeView` 不渲染 `MessageIconActions`（无 Fork 按钮）；当 `closing !== null` 且 `useAccess('session/fork')` 为 `true` 时，渲染 `MessageIconActions` 并传入 `onBranch` 与 `branchUnavailable={data.branchUnavailable || hasLaterChatNode}`。
  - `turn-tail` 节点定义（`conversation-nodes/turn-tail.ts`）在 `closing` 之后出现 `tool/call`、追加 `tool/result`、`llm/retry` 或 `reason.kind === 'error'` 的 `turn/end` 时置 `branchUnavailable: true`；`TurnTailNodeView` 在 `closing.finalNode.seq` 之后存在其他内容节点（如 `turn-error`、`tool-call` 等，跳过 `turn-max-tokens`）时置 `hasLaterChatNode: true`。满足任一条件时，Fork 按钮渲染为 `data-unavailable` 置灰禁用态并提示「仅可从已完成轮次的最后一条消息分支」。
  - `forkAt(seq)`（`apply.ts`）调用 `ctx.uiWorkspace.forkSession(sessionId, ..., { atSeq: seq })` 后自动调用 `ctx.uiWorkspace.openSession(childId)` 打开子会话。
- `@deepseek-ai/dsh-client-ui-slots` 的 `SlotCore.register` 强制要求子槽位 `children` 只能由一个注册方声明：若第二方在 `conversation.chat.node` 上再声明 `conversation.chat.turnTail` 或 `conversation.chat.assistant-actions`，会抛出重复声明错误；而不声明 `children` 则无法获得对应 `renderSlot` 授权。
- `@deepseek-ai/dsh-client-ui-slots` 提供公开的 `ctx.slots.entries('conversation.chat.node')` 与 `ctx.slots.subscribe('conversation.chat.node', listener)`，其 `StoredEntry.component` 在每次 `SessionEntry` 渲染时读取，且 `SlotOutlet` 通过 `host.subscribe` / `host.getVersion` 响应槽位变更。
- 宿主后端 `@deepseek-ai/dsh-api-session-controller`（`commands.ts`、`fork-cut.ts`）与 `@deepseek-ai/dsh-session`（`fork.ts`、`repair.ts`）原生支持从任意已落盘事件截断 Fork：
  - `session.fork({ sessionId, atSeq })` 通过 `resolveForkBoundary(stored, { kind: 'exact', seq })` 在 `stored`（`0 <= seq < persistedEventCount`）中查找精确边界；若 `atSeq` 落在未闭合的 Turn 内，`buildForkSeed` 调用 `openTurnClosers(prefix, { kind: 'forked' })` 自动补全挂起工具调用的错误 `tool/result`、`step/end` 与 `reason.kind === 'forked'` 的 `turn/end`。
  - 对于进程崩溃中断（`interrupted`）且尚未恢复回写日志的冷会话，冷读会在内存中追加不落盘的合成收尾事件（`id` 以 `interrupted-tool-result-` 开头的错误 `tool/result`、`step/end`、`turn/end`），其 `seq >= persistedEventCount`。若前端直接把该合成 `turn/end` 的 `seq` 作为 `atSeq` 传入后端，后端 `resolveForkBoundary` 会返回 `session/fork-unavailable`（`INVALID_BOUNDARY`）。
- `.specify/constitution.md` 原则 II 要求：纯 Node 单测（`pnpm test:code`）覆盖纯逻辑函数与边界，禁止假 DOM 与测 mock；涉及前端 UI 或宿主交互的变更须执行四重隔离实机测试（`.dsh/skills/real-device-test/SKILL.md`）。原则 VI 要求复用 `@deepseek-ai/dsh-client-ui-primitives` 与 `--dsw-*` 主题令牌。

## Technical Decisions

### Decision 1: 通过包装 `turn-tail` 槽位条目的 `component` 保留子槽位与原生渲染

- **Decision**: 在前端分包 `client.extend-turn-fork.js` 中，订阅并定位 `conversation.chat.node` 槽位内 `options.key === 'turn-tail'` 的宿主 `StoredEntry`，将 `entry.component` 替换为可逆包装组件 `WrappedTurnTailNodeView`；插件卸载或开关关闭时还原原 `component` 引用（或属性描述符），并通过一次性注册/注销临时非碰撞 key 刷新槽位版本，触发已挂载视图即时切换。
- **Rationale**: `SlotCore.register` 禁止第二个注册方重复声明 `conversation.chat.turnTail` 与 `conversation.chat.assistant-actions` 子槽位。在宿主原 `StoredEntry` 外层包装 `component` 可以完整保留宿主提供的 `renderSlot`、`usePerformanceUsage`、8 种语言 `t`、`MessageIconActions`、`TurnUsagePanel` 与全部 CSS 模块样式，同时通过 `try/catch` 与属性描述符校验保证宿主升级不兼容时安全降级、卸载时零残留。
- **Alternatives considered**:
  - 以 `priority: -2` 新增一条 `conversation.chat.node` 注册并自行实现 `TurnTailNodeView`：会触发 `children` 重复声明报错，且缺失宿主私有的 `usePerformanceUsage` 注入、`TurnUsagePanel` 与多语言字典。
  - 通过 DOM/CSS 事件捕获劫持已禁用按钮的点击：原 `MessageIconActions` 在 `branchUnavailable` 为 `true` 时保留 `data-unavailable` 置灰样式、将 Tooltip 文案写死为「仅可从已完成轮次的最后一条消息分支」且省略 `onClick`，无法真正恢复原生可用态与提示。

### Decision 2: 非入侵式屏蔽 `branchUnavailable` 与 `hasLaterChatNode`

- **Decision**: `WrappedTurnTailNodeView` 对传入原组件的 props 做两项纯变换：
  1. 若 `node.data.branchUnavailable === true`，浅克隆 `node` 将 `data.branchUnavailable` 置为 `false`。
  2. 用稳定的 `WeakMap` 缓存包装 `useChat` 传入的 `ChatSnapshot`，重写 `snapshot.nodes.get(key)` 使返回的节点 `anchorSeq` 为 `Number.NEGATIVE_INFINITY`，使原组件内部 `hasLaterChatNode` 计算恒为 `false`，同时保持 `snapshot.timeline.turnOrder`、`node.kind` 与 `node.data.blocks` 原样不变，确保 `endsWithResponse`（`always` / `hover` 显隐判断）完全准确。
- **Rationale**: 不依赖 React Hook 调用顺序，即便宿主在后续补丁版本中调整内部 Hook 顺序仍保持稳定；且 `useChat` 返回值仍为原始 `boolean`，不破坏 `useSyncExternalStoreWithSelector` 的引用相等优化。
- **Alternatives considered**: 按调用计数拦截第 1 次 `useChat` 调用。对组件内部 Hook 顺序产生脆弱耦合，且在条件分支变化时风险较高。

### Decision 3: 冷读 `interrupted` Turn 截断边界 `atSeq` 解析与降级重试

- **Decision**: 封装 `forkAt` 处理：
  - 若 `node.location.turn.end?.data.reason.kind !== 'interrupted'`，直接调用宿主 `props.forkAt(seq)`。
  - 若 `reason.kind === 'interrupted'` 且拿到 `sessionId`、`ctx.uiWorkspace` 与 `ctx.sessions.binding(sessionId)`：先调用 `uiWorkspace.forkSession(sessionId, undefined, { atSeq: seq })`；若因冷读合成事件尚未落盘而失败，调用纯函数 `resolveInterruptedFallbackSeq(entries, seq)` 跳过末尾 `turn/end (interrupted)`、同时间戳 `step/end` 与 `id` 以 `interrupted-tool-result-` 开头的合成 `tool/result`，取该 Turn 或事件流中最后一个已落盘事件的 `seq` 重试 `forkSession` 并调用 `openSession(childId)`。
- **Rationale**: 在客户端无法仅从事件负载区分 `interruptedTurnClosers` 是否已经恢复落盘；优先使用 `turn/end.seq` 可在已落盘会话上保留完整历史并在失败时无感回退到最后已落盘事件，使后端 `buildForkSeed` 自动闭合为 `forked`。
- **Alternatives considered**: 一律跳过 `interrupted` 末尾全部 closer 事件后直接传前序 `seq`。若会话已完成崩溃恢复落盘，会不必要地丢失已落盘的 `interrupted` 提示信息并多生成 `forked` 闭合事件。

### Decision 4: 归入「体验优化」独立开关与按需分包

- **Decision**: 在「体验优化」行新增第 6 个布尔配置项 `extendTurnFork`（默认 `true`、`.volatile()`），同步纳入 `RowName`、`readRowStatus`、`experienceOptimizationDraftFromConfig`、`experienceOptimizationConfigOps` 与 `src/client/status.ts` 按需分包 `client.extend-turn-fork.js`。
- **Rationale**: 严格沿用 `disableTransitions` 与 `keepTerminalMounted` 等纯前端体验优化项的成熟开关架构，支持在 Plugins 页热切换与立即生效，关闭时完整卸载子插件 fiber 并恢复宿主原生状态。
- **Alternatives considered**: 与 `client.perf-optimization.js` 合并为同一文件。保持独立分包职责清晰、便于按需加载，也避免给现有 `perf-optimization` 模块引入 React 与 Chat 槽位耦合。
