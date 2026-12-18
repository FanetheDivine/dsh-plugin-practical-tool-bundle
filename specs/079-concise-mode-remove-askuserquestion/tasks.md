---
description: "简洁模式移除 ask_user_question 任务清单"
---

# Tasks: 简洁模式移除 ask_user_question

**Input**: Design documents from `specs/079-concise-mode-remove-askuserquestion/`
**Prerequisites**: plan.md, spec.md, research.md, quickstart.md

## Phase 1: User Story 1 - 简洁模式不再声明提问工具 (Priority: P1) 🎯 MVP

**Goal**: 从 `lite` 预设清单删除 `tool-ask-user`，同步测试、文档与变更日志，并通过质量门禁。

**Independent Test**: `pnpm format && pnpm run full-check` 退出码 `0`，且 `tests/lite-preset.test.ts` 断言 15 行清单、不含 `tool-ask-user`。

- [X] T001 [US1] 从 `cordis.patch.yml` 的 `lite` 预设 `config.plugins` 删除 `tool-ask-user` 子行，保留其余 15 个子行与配置不变
- [X] T002 [US1] 更新 `tests/lite-preset.test.ts`：子行清单断言改为 15 行并移除 `tool-ask-user`，补充断言 `plugins` 不含 `tool-ask-user` 与 `@deepseek-ai/dsh-tool-ask-user`
- [X] T003 [P] [US1] 更新 `docs/how-it-works.md` 与 `AGENTS.md`：简洁模式工具数改为 15，移除「提问」模块描述
- [X] T004 [P] [US1] 在 `CHANGELOG.md` 未发布条目录入简洁模式移除 `ask_user_question`
- [X] T005 [US1] 运行 `pnpm format && pnpm run full-check`，确认全部检查与测试通过

## Dependencies & Execution Order

- T001 → T002 → T005。
- T003、T004 与 T002 可并行，随后执行 T005。

## Parallel Example

```text
同时执行 T002、T003、T004，完成后执行 T005。
```

## Implementation Strategy

单阶段完成：T001 为唯一功能改动，其余为测试、文档与门禁同步。
