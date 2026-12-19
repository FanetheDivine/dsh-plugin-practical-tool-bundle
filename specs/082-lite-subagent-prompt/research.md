# Research: 简洁模式补充 subagent 与 send_message 系统提示词

## Findings

- `src/codex-behavior/prompts.ts` 导出五段静态英文提示词，其中 `EXECUTION_AND_DECISIONS`（段 `codex:execution-decisions`，order `120`）当前为 154 词，五段合计 648 词。
- `tests/codex-behavior.test.ts` 校验五段名称、段序（`100`–`140`）、逐字一致性、无 `{{` 插值/模型名/外部品牌名、核心规则匹配、词数区间（`> 550` 且 `<= 700`）与卸载释放 5 次。
- `src/lite-send-message/index.ts` 已在 `send_message` 工具描述与 `lite-send-message:identity` 中提供点名通信与唤醒空闲代理的用法，但未包含主动分派探索/并行任务与唤醒已报错子代理的通用行为约束。
- 宿主 `@deepseek-ai/dsh-subagent` 在子代理报错结束时仅向父代理发送 `Background subagent <childName> failed before it finished.` 结算消息并冷卸载句柄；持久化会话与 `continuable` 描述符均保留，`send_message` 可冷恢复并唤醒已报错子代理继续执行。
- 新增两条精简英文规则约 25 词，五段总词数约 673 词，保留在 700 词上限内。

## Decision

在 `src/codex-behavior/prompts.ts` 的 `EXECUTION_AND_DECISIONS` 末尾增加两条英文规则：

- `- Leverage subagents for exploration and parallelizable tasks.`
- `- Use send_message to message a subagent, or to wake an idle or failed subagent to continue.`

同步更新 `tests/codex-behavior.test.ts`、`docs/how-it-works.md`、`docs/development.md` 与 `CHANGELOG.md`。

## Alternatives Considered

- 将第二条规则拆入 `lite-send-message:identity` 或 `send_message` 工具描述：与 `D-001` 确认的集中保留在 `codex-behavior` 方案不一致，且不利于在 `## Execution and decisions` 中统一约束子代理调度策略。
- 新增第六段行为提示词：会改变既有的五段注册结构与卸载计数断言。
