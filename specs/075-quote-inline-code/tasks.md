---
description: "Task list for 075-quote-inline-code implementation"
---

# Tasks: Markdown 渲染态跨行内代码选中文本可引用

**Input**: Design documents from `/specs/075-quote-inline-code/`

**Prerequisites**: plan.md (Approved), spec.md (Approved), research.md, data-model.md, quickstart.md

**Tests**: 在 `tests/client-sidebar-text-quote.test.ts` 新增反查回归用例，并回归既有引用单测。

**Organization**: 按实施阶段分组，每个阶段完成后勾选本阶段 `[X]` 并形成 1 个独立实施 commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可在同一阶段内并行修改不同文件
- **[Story]**: 所属用户故事（US1、US2）

## Phase 1: 反查投影修复与回归测试（US1）

**Goal**: `resolveMarkdownSourceRange` 在选区包含行内代码或普通正文字面符号时返回准确源码行列范围；新增测试覆盖 FR-001 至 FR-007。

**Independent Test**: 运行 `pnpm vitest run tests/client-sidebar-text-quote.test.ts`，用户报告的跨行内代码选区、行内代码字面符号、多反引号代码、普通正文词内下划线与多候选消歧用例全部通过。

- [ ] T001 [US1] 重写 `src/client/sidebar-file-tools/text-quote-format.ts` 的 `projectMarkdownVisibleText`：优先识别等长反引号包裹的行内代码跨度并原样保留内容字符与源码偏移，未闭合反引号按字面保留；非代码区间按运行与配对规则剥除强调/删除线分隔符，词内下划线、未配对符号按字面保留；保持链接标签、反斜杠转义、块级前缀跳过与空白折叠的既有行为
- [ ] T002 [US1] 在 `tests/client-sidebar-text-quote.test.ts` 的 `resolveMarkdownSourceRange` 用例组补充回归用例：跨普通正文与行内代码 `` `WORKTREE_PATH` `` 选中 `y to WORKTREE_PATH if` 映射到包含反引号的源码区间；行内代码内 `_`、`*`、`~`、类链接文本与多反引号代码；普通正文 `snake_case` 与未配对星号；选中文中包含重复文本时结合前后文选中正确候选
- [ ] T003 [US1] 运行 `pnpm format && pnpm check`，确认新增反查用例与既有门禁通过

**Checkpoint**: 渲染文本反查修复由自动化测试验证；本阶段形成 1 个实施 commit。

---

## Phase 2: 既有引用约束回归与变更记录（US2 / Polish）

**Goal**: 确认未保存抑制、浮窗定位、芯片插入、点击跳转与跳转兼容逻辑无回归（FR-008、FR-009），并补齐 `CHANGELOG.md` 条目。

**Independent Test**: 运行 `pnpm test:code`，`tests/client-sidebar-text-quote.test.ts` 中既有浮窗、引用插入、未保存抑制与跳转协调用例全部通过；审读 `CHANGELOG.md` 存在本次修复条目。

- [ ] T004 [US2] 运行 `pnpm test:code` 并检查 `tests/client-sidebar-text-quote.test.ts` 既有引用浮窗、未保存抑制、引用芯片插入与跳转协调用例全部通过
- [ ] T005 在 `CHANGELOG.md` 的 `## Unreleased` 下补充本次修复条目，并运行 `pnpm format && pnpm check`

**Checkpoint**: 既有行为与文档记录同步完成；本阶段形成 1 个实施 commit。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1（US1）**：无依赖，先完成投影修复与回归测试。
- **Phase 2（US2 / Polish）**：依赖 Phase 1，验证既有链路并更新变更记录。

### Within Each Phase

- T001 先于 T002、T003；T002 后运行 T003。
- T004 验证既有链路后执行 T005。

### Parallel Opportunities

- 两个阶段均只改一个主要文件，无并行拆分必要。

---

## Implementation Strategy

1. 完成 Phase 1：重写投影、补回归测试、跑门禁，提交实施阶段 commit。
2. 完成 Phase 2：回归既有单测、补 `CHANGELOG.md`、跑门禁，提交实施阶段 commit。
3. 按 `quickstart.md` 可选做实机确认。

## Notes

- 只改动 `text-quote-format.ts` 与对应测试、变更记录，不调整浮窗、芯片、跳转与构建配置。
- 提交规则遵循 `AGENTS.md`：规划文档门禁与每个实施阶段各对应独立 commit。
