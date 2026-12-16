# Tasks: 右侧文件栏 Vue 代码语法高亮修复

**Input**: Design documents from `/specs/053-sidebar-vue-highlight/`
**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, quickstart.md

**Tests**: 根据项目宪章原则 II，本任务清单包含对应源码单元测试与打包产物回归验证。

**Organization**: 按用户故事与实施阶段组织；每个阶段对应一个独立 git commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无前置未完成任务依赖）
- **[Story]**: 所属用户故事（`[US1]`、`[US2]`）

---

## Phase 1: Setup（依赖引入与锁文件更新）

**Purpose**: 安装 `@codemirror/lang-vue` 到 `devDependencies` 并更新锁文件

- [X] T001 在 `package.json` 的 `devDependencies` 中安装 `@codemirror/lang-vue` 并同步更新 `pnpm-lock.yaml`

---

## Phase 2: User Story 1 - 在右侧文件栏打开 `.vue` 文件显示完整语法高亮 (Priority: P1) 🎯 MVP

**Goal**: 在右侧文件栏打开 `.vue` 文件时，对 `<template>`、`<script>`（含 JS/TS/JSX/TSX）和 `<style>`（含 CSS/SCSS/Sass/Less/PostCSS）区块提供与宿主 `--shiki-token-*` 一致的完整语法高亮，并支持编辑态实时刷新

**Independent Test**: 运行 `pnpm check`，确认 `.vue`/`.VUE` 语言解析、Vue SFC 语法树标记（含 `tok-tagName`、`tok-attributeName`、`tok-keyword`、`tok-function`、`tok-string`、`tok-propertyName` 等）、`EDITOR_STYLE_CSS` 主题变量映射以及 `EditableCodeEditor` 实例挂载测试全部通过

- [X] T002 [US1] 更新 `src/client/sidebar-file-tools/editor-engine.ts`：引入 `vue`、`html`（补充 `<script lang="tsx|jsx">` 与 `<style lang="scss|sass|less|postcss">` 嵌套语言解析）、`tsxLanguage`/`jsxLanguage`/`cssLanguage`，在 `resolveEditorLanguage` 中添加 `case 'vue':` 返回 `{ label: 'vue', extension: createVueLanguageSupport() }`，并在 `syntaxTokenHighlighter`（由原 `functionHighlighter` 扩展）中补充 `tags.tagName -> tok-tagName` 与 `tags.attributeName -> tok-attributeName`
- [X] T003 [US1] 更新 `src/client/sidebar-file-tools/editable-document.tsx`：在 `EDITOR_STYLE_CSS` 中补充 `.tok-tagName`、`.tok-attributeName`、`.tok-propertyName`、`.tok-labelName`、`.tok-meta`、`.tok-variableName2`、`.tok-invalid` 到宿主 `--shiki-token-*` 变量的配色规则
- [X] T004 [US1] 更新 `tests/client-sidebar-file-tools.test.ts`：新增 `.vue`/`.VUE` 语言解析断言、Vue SFC（`<template>` 指令与插值、`<script setup lang="ts">`、`<style scoped lang="scss">`）语法树 `tok-*` 类名输出验证，以及 `EDITOR_STYLE_CSS` 新增 `--shiki-token-*` 样式规则断言

**Checkpoint**: User Story 1 独立可用并通过测试

---

## Phase 3: User Story 2 - 在冲突 Diff 视图中查看 `.vue` 文件保持语法高亮 (Priority: P2)

**Goal**: 确认 `.vue` 文件发生外部修改冲突并打开 Diff 对比视图时，左右两栏代码编辑器均获得一致的 Vue 语法高亮标记且差异行高亮互不干扰

**Independent Test**: 运行 `pnpm test:code -- tests/client-sidebar-file-tools.test.ts`，验证 Diff 左右面板场景下 `.vue` 路径构造的 `EditableCodeEditor` 同时应用 `vue` 语言扩展与差异行高亮装饰

- [X] T005 [US2] 复核 `src/client/sidebar-file-tools/conflict-tabs.tsx` 中 `resolveEditorLanguage` 与 `EditableCodeEditor` 实例化路径对 `.vue` 的兼容性（仅在必要时调整）
- [X] T006 [US2] 在 `tests/client-sidebar-file-tools.test.ts` 中新增冲突 Diff 视图模拟测试：验证左右两栏 `EditableCodeEditor` 加载 `.vue` 文本后输出 `.tok-tagName` / `.tok-keyword` 等高亮标记，且与差异行装饰（`dsh-sft-diff-removed` / `dsh-sft-diff-added`）兼容

**Checkpoint**: User Story 1 与 User Story 2 均独立可用并通过测试

---

## Phase 4: Polish & Cross-Cutting Concerns（文档同步、实机/全量门禁）

**Purpose**: 同步 `CHANGELOG.md` 变更记录，执行格式化、代码质量门禁与打包产物验证

- [ ] T007 更新 `CHANGELOG.md`，补充右侧文件栏 `.vue` 代码语法高亮修复记录
- [ ] T008 运行 `pnpm format && pnpm check && pnpm build` 完成格式化、类型检查、lint、源码测试与 `dist` 产物测试，并核对 `specs/053-sidebar-vue-highlight/quickstart.md` 全部自动化检查项

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: 无前置依赖，首先完成依赖安装与锁文件提交
- **Phase 2 (US1, MVP)**: 依赖 Phase 1 完成；先实现 `editor-engine.ts` 与 `editable-document.tsx`，再完成 `tests/client-sidebar-file-tools.test.ts` 测试并提交
- **Phase 3 (US2)**: 依赖 Phase 2 完成；补充 Diff 视图验证测试并提交
- **Phase 4 (Polish)**: 依赖 Phase 2 与 Phase 3 完成；同步 `CHANGELOG.md` 并运行全量质量门禁与构建验证后提交

### Implementation Strategy

1. 按 Phase 1 → Phase 2 → Phase 3 → Phase 4 顺序推进，每个 Phase 完成后执行一次局部测试并提交一个对应 commit。
2. 遵循宪章原则 IV 与 V，确保提交前通过 `pnpm format && pnpm check && pnpm build` 且无本机绝对路径残留。
