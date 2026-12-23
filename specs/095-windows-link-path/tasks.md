---
description: "Task list for concise mode system prompt Windows file link path rule"
---

# Tasks: 简洁模式系统提示词 Windows 文件链接路径规范

**Input**: Design documents from `/specs/095-windows-link-path/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `quickstart.md`

**Organization**: Single P1 user story plus final documentation and full quality-gate polish.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., `US1`)
- Include exact file paths in descriptions

## Phase 1: User Story 1 - Windows 下模型按正确盘符路径格式引用文件与代码行 (Priority: P1) 🎯 MVP

**Goal**: 在简洁模式 `codex-behavior` 子行的 `COMMUNICATION`（`codex:communication`，order `140`）中明确 Windows 绝对路径必须省略盘符前的前导 `/`（给出 `[label](C:/path#L10)` 正例与 `/C:/path` 反例），同时保留标准 Markdown 链接、无 `file://`、POSIX 示例、GitHub `#L<n>`/`#L<n>-L<m>` 片段与 `(500, 700]` 词数预算。

**Independent Test**: 运行 `pnpm test:code` 确认 `tests/codex-behavior.test.ts` 与 `tests/lite-preset.test.ts` 全部通过，且五段总词数处于 `501`–`700` 词区间。

### Tests for User Story 1

- [ ] T001 [US1] 核查 `tests/codex-behavior.test.ts` 与 `tests/lite-preset.test.ts` 的函数边界测试覆盖（注册名、依赖、段名与段序 `100`–`140`、非空、无插值与禁用品牌名、词数预算 `(500, 700]`、卸载释放 5 次及 `preset-lite` 声明），确认符合宪章原则 II 且不引入提示词原文断言

### Implementation for User Story 1

- [ ] T002 [US1] 更新 `src/codex-behavior/prompts.ts` 的 `COMMUNICATION` 常量，在文件引用规则中补充 Windows 盘符绝对路径省略前导 `/` 的约束与正反示例（`[label](C:/path#L10)`，`never /C:/path`），保持五段总词数处于 `(500, 700]` 区间

**Checkpoint**: `codex-behavior` 提示词更新完成且 `tests/codex-behavior.test.ts`、`tests/lite-preset.test.ts` 通过

---

## Phase 2: Polish & Cross-Cutting Concerns

**Purpose**: 同步技术文档与变更日志，完成合规审查与全量质量门禁

- [ ] T003 [P] 更新 `docs/how-it-works.md` 中 `codex:communication`（order `140`）的说明，补充 Windows 盘符绝对路径省略前导 `/` 规则
- [ ] T004 [P] 更新 `CHANGELOG.md` 的 `## Unreleased`，录入简洁模式系统提示词补充 Windows 盘符绝对路径规范（禁止 `/C:/...` 前导 `/`）的条目
- [ ] T005 审查 `src/codex-behavior/prompts.ts`、`tests/codex-behavior.test.ts`、`docs/how-it-works.md` 与 `CHANGELOG.md` 满足宪章原则 II、原则 III 与原则 V，运行 `pnpm format && pnpm run full-check` 并验证退出码为 `0`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (User Story 1)**: 无前置阻断，直接开始；`T001` 完成后执行 `T002`。
- **Phase 2 (Polish)**: 依赖 Phase 1 完成；`T003`、`T004` 触及不同文件可并行，`T005` 在前序全部任务完成后执行。

### Parallel Opportunities

- Phase 2 中 `T003`（`docs/how-it-works.md`）与 `T004`（`CHANGELOG.md`）可并行编辑。

## Implementation Strategy

### MVP Scope

- User Story 1（Phase 1）即完整核心修复交付；Phase 2 完成文档同步、合规审查与全量构建打包门禁。
