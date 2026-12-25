# Research: 拓展「体验优化」中的 Turn Fork 能力

## Repository Findings

- 「体验优化」功能行定义在 `src/experience-optimization/index.ts` 与 `src/experience-optimization.ts`，通过 `@deepseek-ai/schemastery` 的 `Config` schema 暴露 `.default(true).volatile()` 布尔开关，并在 `loader/volatile-update` 时串行热切换后端子插件。
- 前端配置面板位于 `src/client/experience-optimization.tsx`，通过 `plugins.row.config` 槽位挂载 DSH 原生 `Switch` 与 `Button`，保存后派发 `ROW_STATUS_REFRESH_EVENT`（`src/rows.ts`）通知 `src/client/status.ts` 立即重查 `GET /api/dsh-practical-tools/status`。
- `src/row-status.ts` 从 `loader.entries()` 与 `effectiveConfig` / `options.config` 读取各开关有效状态，缺省或非法布尔值回落为 `true`；`src/client/status.ts` 根据状态按需加载并装卸前端分包与独立 Cordis fiber。
- 本仓库已有通过 `ctx.slots.register({ name, key, priority: -2 }, ...)` 覆盖宿主 `keyed` 槽位并复用 `ctx.slots.entries(...)` 的成熟模式（见 `src/client/sidebar-file-tools/editable-document.tsx`）。
- 宿主 `@deepseek-ai/dsh-client-ui-chat`（版本 `0.4.0-alpha.1`）中仅有一处界面渲染 Fork 图标按钮（`IconBranchOutlineRegular`）：
  - `TurnTailNodeView`（`chat/TurnTailNodeView.tsx`）在 `conversation.chat.node` 槽位以 `key: 'turn-tail'` 注册（声明子槽位 `conversation.chat.turnTail` 与 `conversation.chat.assistant-actions`）。
  - 当 `closing === null` 时 `TurnTailNodeView` 不渲染 `MessageIconActions`（无 Fork 按钮）；当 `closing !== null` 且 `useAccess('session/fork')` 为 `true` 时，渲染 `MessageIconActions` 并传入 `onBranch` 与 `branchUnavailable={data.branchUnavailable || hasLaterChatNode}`。
  - `turn-tail` 节点定义（`conversation-nodes/turn-tail.ts`）在 `closing` 之后出现 `tool/call`、追加 `tool/result`、`llm/retry` 或 `reason.kind === 'error'` 的 `turn/end` 时置 `branchUnavailable: true`；`TurnTailNodeView` 在 `closing.finalNode.seq` 之后存在其他内容节点（如 `turn-error`、`tool-call` 等，跳过 `turn-max-tokens`）时置 `hasLaterChatNode: true`。满足任一条件时，Fork 按钮渲染为 `data-unavailable` 置灰禁用态并提示「仅可从已完成轮次的最后一条消息分支」。
  - `forkAt(seq)`（`apply.ts`）调用 `ctx.uiWorkspace.forkSession(sessionId, ..., { atSeq: seq })` 后自动调用 `ctx.uiWorkspace.openSession(childId)` 打开子会话。
- 宿主后端 `@deepseek-ai/dsh-api-session-controller`（`commands.ts`、`fork-cut.ts`）与 `@deepseek-ai/dsh-session`（`fork.ts`、`repair.ts`）原生支持从任意已落盘事件截断 Fork：
  - `session.fork({ sessionId, atSeq })` 通过 `resolveForkBoundary(stored, { kind: 'exact', seq })` 在 `stored`（`0 <= seq < persistedEventCount`）中查找精确边界；若 `atSeq` 落在未闭合的 Turn 内，`buildForkSeed` 调用 `openTurnClosers(prefix, { kind: 'forked' })` 自动补全挂起工具调用的错误 `tool/result`、`step/end` 与 `reason.kind === 'forked'` 的 `turn/end`。
  - 对于进程崩溃中断（`interrupted`）且尚未恢复回写日志的冷会话，冷读会在内存中追加不落盘的合成收尾事件（错误 `tool/result`、`step/end`、`turn/end`，`seq >= persistedEventCount`）。若前端直接把该合成 `turn/end` 的 `seq` 作为 `atSeq` 传入后端，后端 `resolveForkBoundary` 会返回 `session/fork-unavailable`（`INVALID_BOUNDARY`）。
- `.specify/constitution.md` 原则 II 要求：纯 Node 单测（`pnpm test:code`）覆盖纯逻辑函数与边界，禁止假 DOM 与测 mock；涉及前端 UI 或宿主交互的变更须执行四重隔离实机测试（`.dsh/skills/real-device-test/SKILL.md`）。原则 VI 要求复用 `@deepseek-ai/dsh-client-ui-primitives` 与 `--dsw-*` 主题令牌。
