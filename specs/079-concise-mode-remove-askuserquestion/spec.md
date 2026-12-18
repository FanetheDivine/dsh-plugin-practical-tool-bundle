# Feature Specification: 简洁模式移除 ask_user_question

**Feature Branch**: `feat/079-concise-mode-remove-askuserquestion`

**Created**: 2026-12-19

**Status**: Approved

**Input**: User description: "简洁模式移除 askuserquestion"

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-19

- 范围确认：从简洁模式预设（`lite`）的模块清单中移除 `tool-ask-user`，新建简洁模式会话不再提供 `ask_user_question`，其余模块与配置保持不变。

## Review Record

- 2026-12-19 | Decision: Approved | Scope: current full document | Open items: none | Risks: none

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 简洁模式会话不再提供提问工具 (Priority: P1)

用户新建简洁模式会话时，模型工具列表中不再出现 `ask_user_question`，需要用户决定时通过普通对话文本提问；其余简洁模式能力保持不变。

**Why this priority**: 这是本次请求的唯一目标。

**Independent Test**: 读取 `cordis.patch.yml` 中 `lite` 预设声明并执行 `lite-preset` 单元测试，确认模块清单不含 `tool-ask-user` 且其余模块与配置逐项不变；在真实宿主中新建简洁模式会话，确认工具列表不含 `ask_user_question`。

**Acceptance Scenarios**:

1. **Given** 本包已加载，**When** 读取 `lite` 预设的 `plugins` 清单，**Then** 清单不含 `tool-ask-user` 与 `@deepseek-ai/dsh-tool-ask-user`，共保留 15 个模块。
2. **Given** 用户新建简洁模式会话，**When** 查看会话工具列表，**Then** 不包含 `ask_user_question`，其余既有工具与 `read` 上限 300 行保持可用。

### Edge Cases

- 预设改动只影响新建会话；已有简洁模式会话与热替换前已注册的预设保持旧工具清单，直到新建会话或重启。
- 宿主全局行提供的工具不受本预设清单影响。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `cordis.patch.yml` 的 `lite` 预设 `plugins` 清单 MUST 移除 `tool-ask-user` 条目，简洁模式 MUST NOT 再声明 `@deepseek-ai/dsh-tool-ask-user`。
- **FR-002**: 简洁模式其余 15 个模块、配置与顺序 MUST 保持不变，包括 persona 空前缀、`readLimit: 300`、平台 shell 条件行、`lite-send-message`、`codex-behavior` 与 `compaction` 组。
- **FR-003**: `tests/lite-preset.test.ts` MUST 更新模块清单断言为 15 行，并校验 `ask_user_question` 对应的模块不再出现。
- **FR-004**: `docs/how-it-works.md` 与 `AGENTS.md` MUST 同步简洁模式为 15 个工具并移除「提问」模块描述。

### Key Entities

- **lite 预设模块清单**: `cordis.patch.yml` 中 `preset-lite` 行的 `config.plugins` 列表，决定简洁模式会话的可用工具。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `lite` 预设模块清单长度为 15，`tool-ask-user` 与 `@deepseek-ai/dsh-tool-ask-user` 出现次数均为 0。
- **SC-002**: `pnpm format && pnpm run full-check` 全部通过且退出码为 `0`。

## Assumptions

- 简洁模式行为提示词与前端界面无需改动；模型改用普通对话文本向用户提问。
- 宿主标准模式与其他预设继续保留 `ask_user_question`。
