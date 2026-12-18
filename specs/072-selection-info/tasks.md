---
description: "Task list for 072-selection-info"
---

# Tasks: 编辑态展示选中文本信息

**Input**: Design documents from `specs/072-selection-info/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

**Tests**: 本仓库宪章原则 II 要求代码变更同步更新测试，相关阶段包含测试任务。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- **Single project**: `src/`, `tests/`, `docs/`, `rows/`, `README.md` at repository root

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: 建立选区信息纯逻辑模块与中英文文案，为所有用户故事提供基础。

- [X] T001 Create `src/client/sidebar-file-tools/selection-info.ts` exporting `SelectionSummary`, `countSelectionChars`（按 Unicode 码点统计，包含空格与换行）, `formatSelectionRange`（1-based `L<startLine>:C<startCol>-L<endLine>:C<endCol>`） and `summarizeSelection`; use `import type` for `CodeEditorSelection`.
- [X] T002 Add `sidebarFileTools.editor.selectionInfo` to both `zh` (`{count}字， {range}`) and `en` (`{count} chars, {range}`) dictionaries in `src/client/locales.ts`.
- [X] T003 Create `tests/client-selection-info.test.ts` with unit tests for Unicode code point counting (spaces, newlines, Emoji), `L行:C列-L行:C列` formatting, null/empty behavior and Chinese/English dictionary interpolation.

**Checkpoint**: Pure logic and localized templates are ready and tested.

---

## Phase 2: User Story 1 - 编辑态选中文本后查看选区信息 (Priority: P1)

**Goal**: 在编辑态顶部语言标签右侧展示当前主选区的字数与行列范围。

**Independent Test**: 在编辑态打开 Markdown 文件并选中单行或多行文本，顶部 `markdown` 右侧显示对应 `N字， L行:C列-L行:C列`。

### Implementation for User Story 1

- [X] T004 [US1] Update `src/client/sidebar-file-tools/editable-document.tsx` to track `SelectionSummary | null` from `onSelectionChange` and render a `SelectionInfoBadge` span immediately after `.dsh-sft-lang` with `data-dsh-sft-selection-info="true"` and localized text via `t('sidebarFileTools.editor.selectionInfo', { count, range })`.
- [X] T005 [US1] Add `.dsh-sft-toolbar-main` flex container and `.dsh-sft-selection-info` single-line ellipsis styles to `EDITOR_STYLE_CSS` in `src/client/sidebar-file-tools/editable-document.tsx`, keeping `.dsh-sft-actions` non-shrinking and using DSH `--dsw-*` tokens.
- [X] T006 [P] [US1] Extend `tests/client-selection-info.test.ts` to assert `SelectionInfoBadge` server-rendered markup in Chinese and English, and assert the toolbar layout/ellipsis CSS rules in `EDITOR_STYLE_CSS`.

**Checkpoint**: User Story 1 is functional for clean editing selections and independently testable.

---

## Phase 3: User Story 2 - 选区变化时实时同步 (Priority: P2)

**Goal**: 选区、文档、文件与视图状态变化时，选区信息实时更新或隐藏且不残留过期值。

**Independent Test**: 在未保存草稿、文本引用跳转、清空选区、切换文件与进入渲染态后，选区信息按当前主选区更新或隐藏。

### Implementation for User Story 2

- [X] T007 [US2] Refactor `onSelectionChange` in `src/client/sidebar-file-tools/editable-document.tsx` so selection info updates at callback entry before text-quote early returns, clears to `null` for empty selections/doc changes, resets on `resourceAddress` change, and hides while `previewDraft` is active.
- [X] T008 [US2] Extend `tests/client-selection-info.test.ts` with `EditableCodeEditor` selection callback tests covering non-empty selection coordinates/text, empty selection null, and document/selection updates; also assert initial toolbar markup renders `dsh-sft-toolbar-main` without selection info when no selection exists.

**Checkpoint**: User Story 2 live synchronization and hiding behavior are covered by tests.

---

## Phase 4: User Story 3 - 文档与元数据同步 (Priority: P3)

**Goal**: 用户文档、插件管理页元数据与技术文档同步说明编辑态选区信息能力。

**Independent Test**: 查看 `README.md`、`rows/sidebar-file-tools/locale/zh.json`、`en.json`、`docs/how-it-works.md` 与 `docs/development.md`，均包含该能力或新模块与测试的说明。

### Implementation for User Story 3

- [X] T009 [P] [US3] Add the edit-mode selection info capability to the file tools list in `README.md` and to `rows/sidebar-file-tools/locale/zh.json` and `rows/sidebar-file-tools/locale/en.json` meta descriptions.
- [X] T010 [P] [US3] Document the selection info mechanism in `docs/how-it-works.md` and add `tests/client-selection-info.test.ts` to the test map in `docs/development.md`.
- [X] T011 [US3] Add assertions in `tests/client-selection-info.test.ts` that `README.md` and row metadata descriptions mention edit-mode selection info, and run `pnpm vitest run tests/client-selection-info.test.ts tests/metadata.test.ts`.

**Checkpoint**: User-visible documentation, metadata and technical docs are synchronized.

---

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: 全量质量门禁与构建验证，确保主分包不引入 CodeMirror 且产物正常。

- [X] T012 Run `pnpm format && pnpm check` and fix any format, type, lint or test issues.
- [X] T013 Run `pnpm build` and verify build plus `test:dist` pass.
- [X] T014 Review final diff against `quickstart.md` scenarios, confirm every task checkbox is updated, and ensure no local absolute paths were introduced.

---

## Phase 6: I-001 选区信息分隔符与醒目样式修订

**Purpose**: 根据实机验收反馈 [I-001]，中文分隔符改用英文逗号，并提高选区信息的视觉醒目度。

- [ ] T015 [I-001] Change `sidebarFileTools.editor.selectionInfo` Chinese template in `src/client/locales.ts` to `{count}字, {range}` (ASCII comma plus one space) while keeping English `{count} chars, {range}`.
- [ ] T016 [I-001] Update `.dsh-sft-selection-info` in `EDITOR_STYLE_CSS` in `src/client/sidebar-file-tools/editable-document.tsx` to use `var(--dsw-alias-label-primary)` and `font-weight: 600` for a more prominent label while keeping single-line ellipsis.
- [ ] T017 [I-001] Update `tests/client-selection-info.test.ts` expected Chinese output/markup and CSS assertions for the ASCII comma and prominent styles; update `docs/how-it-works.md` wording to `N字, L行:C列-L行:C列` and note the prominent style.
- [ ] T018 [I-001] Run `pnpm format && pnpm check && pnpm build`, verify the live real-device GUI reflects the updated format/style, and mark I-001 `Resolved` in `specs/072-selection-info/issues.md`.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Foundational (Phase 1)**: No dependencies, blocks all user stories.
- **User Story 1 (Phase 2)**: Depends on Phase 1.
- **User Story 2 (Phase 3)**: Depends on Phase 1 and Phase 2 component wiring.
- **User Story 3 (Phase 4)**: Depends on Phase 1 and can proceed after implementation details are settled.
- **Polish (Phase 5)**: Depends on Phases 1-4.
- **Revision (Phase 6)**: Depends on Phases 1-5 and issue I-001; revises locale, style, tests and docs.

### User Story Dependencies

- **User Story 1**: Can start after Foundational; delivers the MVP display.
- **User Story 2**: Builds on US1 component state to cover live sync and hiding edge cases.
- **User Story 3**: Independent documentation and metadata update; can run once behavior and module names are fixed.

### Parallel Opportunities

- T009 and T010 touch different documentation/metadata files and can run in parallel.
- T006 can run after T004/T005 and is independent of T007/T008.
- T011 depends on T009 and T010.

---

## Parallel Example: User Story 3

```bash
# Run documentation and metadata updates together:
Task: "Update README.md and rows/sidebar-file-tools/locale/*.json"
Task: "Update docs/how-it-works.md and docs/development.md"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Foundational.
2. Complete Phase 2: User Story 1.
3. Stop and validate US1 independently.
4. Continue with US2 live sync, US3 docs sync, then Phase 5 quality gates.

### Incremental Delivery

1. Phase 1 adds tested pure logic and localized templates.
2. Phase 2 adds the toolbar display and styles.
3. Phase 3 hardens update/hide lifecycle across dirty drafts, jumps, file switches and previews.
4. Phase 4 updates README, metadata and technical docs.
5. Phase 5 runs format, check, build and final review.
6. Phase 6 applies I-001: ASCII comma separator and more prominent selection info styling, then reruns format, check, build and real-device verification.

---

## Notes

- Each implementation phase maps to one commit including the completed `[X]` checkboxes.
- Keep CodeMirror out of `client.sidebar-file-tools.js`; `selection-info.ts` uses type-only imports.
- Verify tests fail before implementation where practical and rerun affected tests after each phase.
