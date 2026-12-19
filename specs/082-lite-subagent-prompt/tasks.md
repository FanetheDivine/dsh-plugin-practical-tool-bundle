---
description: "简洁模式补充 subagent 与 send_message 系统提示词任务清单"
---

# Tasks: 简洁模式补充 subagent 与 send_message 系统提示词

**Input**: Design documents from `specs/082-lite-subagent-prompt/`
**Prerequisites**: plan.md, spec.md, research.md, quickstart.md

## Phase 1: User Story 1 & User Story 2 - 简洁模式补充 subagent 委派与 send_message 唤醒规则 (Priority: P1) 🎯 MVP

**Goal**: 在 `codex-behavior` 的 `EXECUTION_AND_DECISIONS` 段新增探索/并行使用 `subagent` 与 `send_message` 发消息或唤醒 `idle`/`failed` `subagent` 两条静态英文规则，同步测试、文档与变更日志，并通过全量质量门禁。

**Independent Test**: `pnpm format && pnpm run full-check` 退出码为 `0`，且 `tests/codex-behavior.test.ts` 验证两条新增英文规则、五段顺序（`100`–`140`）、静态约束与 700 词预算全部通过。

- [ ] T001 [US1] [US2] 更新 `src/codex-behavior/prompts.ts` 的 `EXECUTION_AND_DECISIONS`（同步更新常量注释），在末尾追加 `- Leverage subagents for exploration and parallelizable tasks.` 与 `- Use send_message to message a subagent, or to wake an idle or failed subagent to continue.`
- [ ] T002 [US1] [US2] 更新 `tests/codex-behavior.test.ts`，校验 `EXECUTION_AND_DECISIONS` 覆盖探索/并行任务使用 `subagent`、使用 `send_message` 发消息或唤醒 `idle`/`failed` `subagent`、不含 `429` 字样，且总词数维持在 `551`–`700` 词
- [ ] T003 [P] [US1] [US2] 更新 `docs/how-it-works.md` 与 `docs/development.md`，同步 `codex:execution-decisions` 与 `tests/codex-behavior.test.ts` 的说明
- [ ] T004 [P] [US1] [US2] 在 `CHANGELOG.md` 未发布 `### Changed` 节录入简洁模式系统提示词新增 `subagent` 与 `send_message` 规则条目
- [ ] T005 [US1] [US2] 运行 `pnpm format && pnpm run full-check`，确认类型检查、lint、源码测试、构建与产物测试全部通过

## Dependencies & Execution Order

- T001 → T002 → T005。
- T003、T004 与 T002 可并行执行，全部完成后执行 T005。

## Parallel Example

```text
T001 完成后，同时执行 T002、T003、T004，最后执行 T005。
```

## Implementation Strategy

单阶段完成：两项规则同属 `EXECUTION_AND_DECISIONS` 静态常量，合并在一个实施阶段内完成更新、测试、文档同步与质量门禁验证。
