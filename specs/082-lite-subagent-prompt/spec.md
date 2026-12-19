# Feature Specification: 简洁模式补充 subagent 与 send_message 系统提示词

**Feature Branch**: `feat/082-lite-subagent-prompt`

**Created**: 2026-12-20

**Status**: Approved

**Input**: User description: "调整简洁模式（lite preset）的系统提示词，增加以下两句：1. 探索和可以并行的任务，充分利用 subagent。2. send_message 可以发消息或者唤醒 subagent。第二句的原因：上游限流，会遇到 429 问题。"

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-20

- 仓库探索结论：`src/codex-behavior/prompts.ts` 当前为 5 段纯英文静态提示词（共 648 词，`tests/codex-behavior.test.ts` 校验上限 700 词）；`src/lite-send-message/index.ts` 已在工具描述与 `lite-send-message:identity` 中说明向根/子代理发送消息与唤醒空闲代理的机制。
- 宿主行为核查结论（`@deepseek-ai/dsh-subagent`、`@deepseek-ai/dsh-agent-loop`）：子代理报错退出后只销毁内存常驻句柄，持久化 `Session` 与 `continuable` 描述符完整保留；宿主给父代理的报错通知仅写 `Background subagent <name> failed before it finished.` 而不提示可继续发消息，但父代理调用 `send_message` 可自动冷恢复已报错子代理并继续执行。
- [D-001] Q: 两条提示词的语言与归属位置：并入 `codex-behavior` 现有英文 `## Execution and decisions` 段，还是拆入 `lite-send-message:identity` 上下文或新增独立段落？ -> A: 选 A，全部并入 `codex-behavior` 的英文 `## Execution and decisions` 段（order 120），沿用与现有五段一致的英文精简句式。
- [D-002] Q: 第二句的语义粒度：是否在提示词中明确提及上游 429 限流中断场景，还是仅保留通用的发消息或唤醒 `subagent` 表述？ -> A: 不写 429 限流特定错误码，采用通用表述并同时覆盖空闲（`idle`）与已报错/失败（`failed`）的 `subagent` 唤醒继续工作。

## Review Record

- 2026-12-20 | Decision: Approved | Scope: current full document | Open items: none | Risks: 预设改动仅对新建简洁模式会话生效；不点名 429 时依赖模型将 `failed` 通知与提示词中的唤醒规则关联。用户确认按覆盖 `idle` 与 `failed` subagent 的表述批准规格并授权自行推进后续全流程。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 鼓励对探索与并行任务使用 subagent (Priority: P1)

用户使用简洁模式（`lite`）发起包含代码探索或可并行拆分的任务时，模型在 `codex-behavior` 的 `## Execution and decisions` 行为约束段中收到英文指引，优先利用 `subagent` 分担探索与可并行工作。

**Why this priority**: 直接提升简洁模式在多步骤探索与并行任务中的执行效率，是本次调整的首要要求。

**Independent Test**: 装配简洁模式预设的系统提示词，校验 `codex:execution-decisions`（order 120）包含鼓励对探索与可并行任务使用 `subagent` 的英文规则，且其他预设不受影响。

**Acceptance Scenarios**:

1. **Given** 用户在简洁模式会话中下发任务，**When** 系统组装简洁模式系统提示词，**Then** `## Execution and decisions` 段包含「探索和可以并行的任务充分利用 `subagent`」对应的英文规则。
2. **Given** 用户在其他预设（如标准模式）下使用，**When** 系统组装对应预设的系统提示词，**Then** `codex-behavior` 提示词仅在简洁模式生效，其他预设不变。

---

### User Story 2 - 指引通过 send_message 向 subagent 发消息或唤醒空闲及报错的 subagent (Priority: P1)

用户使用简洁模式协作时，模型在 `## Execution and decisions` 行为约束段中明确得知可使用 `send_message` 向 `subagent` 发送消息，或唤醒处于空闲（`idle`）或已报错停止（`failed`）的既有 `subagent` 继续工作，从而避免子代理因 429 等报错提前结束时重复起新子代理。

**Why this priority**: 宿主报错通知仅提示 `failed before it finished.` 而不提示可继续发消息，明确覆盖 `idle` 与 `failed` 状态才能让模型在遇到上游 429 限流中断后复用既有子代理的完整上下文。

**Independent Test**: 装配简洁模式预设的系统提示词，校验 `codex:execution-decisions` 包含「`send_message` 可用于发消息或唤醒 `idle` / `failed` 的 `subagent` 继续工作」的英文规则，不含 429 等特定错误码字样，且五段总词数仍在 700 词预算内。

**Acceptance Scenarios**:

1. **Given** 简洁模式系统提示词已组装，**When** 模型读取 `## Execution and decisions` 段，**Then** 该段包含说明 `send_message` 可向 `subagent` 发消息或唤醒 `idle` / `failed` 的 `subagent` 继续工作的英文规则。
2. **Given** `subagent` 处于工作、空闲或报错结束状态，**When** 调用方需要补充信息或唤醒其继续执行，**Then** 提示词已提供使用 `send_message` 复用既有子代理的行为依据，同时 `lite-send-message` 既有工具描述与身份上下文保持不变。

---

### Edge Cases

- 提示词内容保持静态纯英文、简洁，五段总词数控制在 `codex-behavior` 既定预算内（550–700 词），不包含模型名、动态插值占位符或外部产品品牌名。
- 预设提示词调整仅影响简洁模式，其他预设的系统提示词与工具清单保持不变。
- `subagent` 与 `send_message` 工具的既有名称、参数、描述、身份上下文及运行时调用语义保持不变。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `codex-behavior` 的 `## Execution and decisions`（`codex:execution-decisions`，order `120`）MUST 新增英文行为规则，要求对探索任务和可并行任务充分利用 `subagent`。
- **FR-002**: `codex-behavior` 的 `## Execution and decisions`（`codex:execution-decisions`，order `120`）MUST 新增通用英文行为规则，说明 `send_message` 可用于向 `subagent` 发送消息，或唤醒空闲（`idle`）与失败/报错（`failed`）的 `subagent` 继续工作，不写入 429 等特定限流错误码字样。
- **FR-003**: `codex-behavior` 五段静态英文提示词 MUST 维持固定段名与段序（`100`–`140`），无模板插值占位符、模型名或外部品牌名，且五段总词数保持在 550–700 词预算内。
- **FR-004**: 简洁模式的 15 个工具清单、`lite-send-message` 既有工具定义与身份上下文及既有五段行为约束的原有条款 MUST 保持完整有效。
- **FR-005**: `tests/codex-behavior.test.ts` 与相关技术文档 MUST 同步覆盖新增的两条规则及更新后的提示词校验。

### Key Entities

- **`codex:execution-decisions`（order `120`）**: 简洁模式 `codex-behavior` 五段通用行为约束中的第三段，承载推进执行、决策纪律与子代理协作规则。
- **`subagent`**: 简洁模式用于承担独立探索或并行任务的派生代理工具。
- **`send_message`**: 简洁模式用于在代理树内发送消息并唤醒空闲或报错冷卸载子代理的工具。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `codex:execution-decisions` 段文本同时包含「探索与并行任务使用 `subagent`」与「`send_message` 发送消息或唤醒 `idle` / `failed` `subagent` 继续工作」两项英文规则，检出率 100%。
- **SC-002**: `codex-behavior` 五段总词数大于 550 且不超过 700，静态文本校验（无插值、无模型名、无外部品牌名）100% 通过。
- **SC-003**: 全量质量检查与测试套通过，退出码为 `0`。

## Assumptions

- 宿主 `subagent` 与 `lite-send-message` 提供的底层能力已支持向工作中的子代理发消息以及冷恢复并唤醒空闲或报错结束的 `continuable` 子代理。
- 简洁模式预设的子行清单与工具数量维持现状。
