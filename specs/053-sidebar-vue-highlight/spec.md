# Feature Specification: 右侧文件栏 Vue 代码语法高亮修复

**Feature Branch**: `fix/053-sidebar-vue-highlight`

**Created**: 2026-12-16

**Status**: Waived

**Input**: User description: "“右侧文件栏”的bug vue的代码没有高亮"

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-16

- [Exploration] `src/client/sidebar-file-tools/editable-document.tsx` 已将 `vue` 列入 `EDITABLE_TEXT_EXTENSIONS`，右侧文件栏打开 `.vue` 文件由本插件的 `EditableCodeEditor` 渲染。
- [Exploration] `src/client/sidebar-file-tools/editor-engine.ts` 的 `resolveEditorLanguage(filePath)` 未定义 `vue` 分支，`.vue` 路径落入 `default` 返回空扩展 `[]`，导致正文以纯文本无高亮显示。
- [Exploration] `src/client/sidebar-file-tools/conflict-tabs.tsx` 中的冲突 Diff 左右两栏均复用 `EditableCodeEditor` 与 `resolveEditorLanguage`，补齐 `.vue` 语言解析后 Diff 视图可同步获得高亮。
- [Exploration] `src/client/sidebar-file-tools/editor-engine.ts` 当前通过 `classHighlighter` 与 `functionHighlighter` 输出 `tok-*` 类名，并在 `editable-document.tsx` 的 `EDITOR_STYLE_CSS` 中映射 `--shiki-token-*` 配色变量；需核实 Vue 模板标签、属性及内嵌脚本/样式产生的语法标记在现有样式映射下均能获得有效着色。
- [D-001] Q: 右侧文件栏中 `.vue` 文件的语法高亮作用域应覆盖整个单文件组件（含 `<template>`、`<script>`、`<style>` 区块）还是仅覆盖部分区块？ -> A: 覆盖整个 Vue 单文件组件，包含 `<template>`（含 Vue 指令与 `{{ }}` 插值表达式）、`<script>`（含 `setup` 与 `lang="ts"` / `tsx` / `jsx` 等）与 `<style>`（含 `scoped` 与 `lang="scss"` / `less` 等）全部区块（用户授权自主推进，采用工程合理默认方案）。
- [D-002] Q: 修复范围是否同时覆盖正常编辑视图与冲突对比 Diff 视图（含 `.vue` 文件后缀大小写兼容）？ -> A: 同时覆盖常规可编辑视图与冲突对比 Diff 左右两栏，并对 `.vue` 后缀大小写不敏感匹配（用户授权自主推进，采用工程合理默认方案）。

## Review Record

- 2026-12-16 | Decision: Waived | Scope: current full document | Open items: none | Risks: 需确认 `@codemirror/lang-vue` 内嵌 `<script lang="ts">` 与 `<template>` 标签/属性的高亮类名在当前 `--shiki-token-*` 主题映射下的覆盖完整性，以及在真实 DSH 宿主上验证明暗主题着色效果 — 用户回复「后续自行推进即可」，按宪章 Governance 授权豁免审查门禁并自主推进至实现与验证。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 在右侧文件栏打开 `.vue` 文件显示完整语法高亮 (Priority: P1)

用户在启用「右侧文件栏增强」后，从右侧文件栏打开任意 `.vue` 单文件组件。代码正文以语法高亮颜色呈现模板标签、脚本代码和样式代码，并支持编辑与保存。

**Why this priority**: `.vue` 文件缺少语法高亮导致代码可读性大幅下降，是用户明确反馈的核心缺陷。

**Independent Test**: 在右侧文件栏打开包含 `<template>`、`<script>`、`<style>` 的 `.vue` 文件，检查各区块均呈现与宿主主题匹配的语法高亮色彩。

**Acceptance Scenarios**:

1. **Given** 「右侧文件栏增强」已启用，**When** 用户在右侧文件栏打开 `.vue` 文件，**Then** 编辑器正文为 `<template>`、`<script>`、`<style>` 等语法元素展示语法高亮颜色。
2. **Given** 用户正在编辑已打开的 `.vue` 文件，**When** 修改模板标签、脚本语句或样式规则，**Then** 语法高亮随输入实时更新且保存行为保持正常。

---

### User Story 2 - 在冲突 Diff 视图中查看 `.vue` 文件保持语法高亮 (Priority: P2)

当 `.vue` 文件发生磁盘变更冲突并打开对比 Diff 视图时，左右两栏中的 `.vue` 代码内容同样显示一致的语法高亮，便于用户分辨代码差异。

**Why this priority**: 保持正常编辑视图与冲突 Diff 视图视觉一致，避免对比冲突时失去语法高亮辅助。

**Independent Test**: 触发 `.vue` 文件冲突后打开 Diff 视图，检查左右两栏文本均按 Vue 语法高亮显示。

**Acceptance Scenarios**:

1. **Given** `.vue` 文件处于冲突状态并打开 Diff 视图，**When** 用户查看左右两栏代码内容，**Then** 两侧正文均呈现 `.vue` 语法高亮，且差异标识清晰可读。

---

### Edge Cases

- `.vue` 文件为空或仅包含单个区块（如仅有 `<script setup>` 或仅有 `<template>`）时，仍可正常渲染与编辑。
- 文件后缀为大写或混合大小写（如 `.VUE`）时，同样识别为 Vue 语法。
- `.vue` 文件内 `<script lang="ts">`、`<style scoped lang="scss">` 等带语言属性的区块，可正常着色而不退化为纯文本或报错。
- 停用「右侧文件栏增强」后，宿主原有预览行为保持完好。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 当「右侧文件栏增强」启用时，系统 MUST 为扩展名为 `.vue`（不区分大小写）的文件启用 Vue 语法高亮。
- **FR-002**: `.vue` 文件的语法高亮 MUST 在右侧文件栏的常规代码编辑视图与 Diff 对比视图中一致生效。
- **FR-003**: `.vue` 文件中的 `<template>`、`<script>` 与 `<style>` 区块（含常用 `lang` 属性如 `ts`、`tsx`、`jsx`、`scss`、`less`）MUST 正常应用语法高亮，并随实时编辑即时刷新。
- **FR-004**: 语法高亮配色 MUST 与右侧文件栏现有代码编辑主题令牌保持一致，在明暗主题下均可清晰分辨。

### Key Entities *(include if feature involves data)*

- **可编辑文档视图**: 右侧文件栏中展示文本代码、行号与语法高亮的编辑区域。
- **语言识别映射**: 将文件扩展名关联到对应语法高亮规则的映射逻辑。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 打开任意有效 `.vue` 文件后，`<template>`、`<script>` 与 `<style>` 区块均呈现多色语法高亮标记，不再全部显示为单一纯文本颜色。
- **SC-002**: 自动化测试覆盖 `.vue` 文件扩展名识别、语法树高亮标记输出及常规编辑与 Diff 场景，且全部测试与构建检查通过。

## Assumptions

- 右侧文件栏的代码编辑器已有基于文件扩展名的语言高亮分发机制，此次问题属于缺少 `.vue` 对应的语言高亮支持或映射遗漏。
- 目标用户在启用「右侧文件栏增强」的情况下使用右侧文件栏查看与编辑 `.vue` 文件。
