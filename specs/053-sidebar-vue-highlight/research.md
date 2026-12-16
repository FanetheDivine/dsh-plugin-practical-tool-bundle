# Research: 右侧文件栏 Vue 代码语法高亮修复

**Feature Branch**: `fix/053-sidebar-vue-highlight`
**Created**: 2026-12-16

## 1. `.vue` 文件高亮缺失根因

- **Decision**: 在 `src/client/sidebar-file-tools/editor-engine.ts` 的 `resolveEditorLanguage(filePath)` 中新增 `case 'vue':`，返回 `{ label: 'vue', extension: createVueLanguageSupport() }`。
- **Rationale**: `src/client/sidebar-file-tools/editable-document.tsx` 的 `EDITABLE_TEXT_EXTENSIONS` 已包含 `'vue'`，因此右侧文件栏打开 `.vue` 文件时由 `EditableCodeEditor` 接管。`resolveEditorLanguage` 缺少 `'vue'` 分支，导致所有 `.vue` 与 `.VUE` 文件回落至 `default` 分支（`extension: []`），编辑器不挂载任何语法解析器。`conflict-tabs.tsx` 中的 Diff 左右两栏同样调用 `EditableCodeEditor` 与 `resolveEditorLanguage`，补齐后两个视图同步修复。
- **Alternatives considered**: 仅映射到 `html()`。被否决，因为 `html()` 不解析 Vue 模板插值 `{{ expr }}`、`v-*` / `:` / `@` 指令表达式以及指令中的 JS 语法。

## 2. `@codemirror/lang-vue` 引入与多语言 SFC 区块支持

- **Decision**: 在 `package.json` 的 `devDependencies` 中添加 `@codemirror/lang-vue`（当前版本 `0.1.3`），由 `tsdown` 客户端构建按 `alwaysBundle` 规则内联打入 `dist/client.js`；并通过 `vue({ base: html({ nestedLanguages: [...] }) })` 补充 `<script lang="tsx">`、`<script lang="jsx">` 与 `<style lang="scss|sass|less|postcss">` 的嵌套解析器配置。
- **Rationale**:
  - `@codemirror/lang-vue` 是 CodeMirror 6 官方提供的 Vue 单文件组件语言包，直接复用仓库既有的 `@codemirror/lang-html`、`@codemirror/lang-javascript`、`@codemirror/language`、`@lezer/highlight` 等依赖，仅引入极小体量的 Vue 模板增量解析器与 `@lezer/lr`。
  - 默认 `html()` 的 `defaultNesting` 已支持 `<script lang="ts">` 与普通 `<script>` / `<style>`，但不匹配 `<script lang="tsx">`、`lang="jsx"` 与 `<style lang="scss|less|sass|postcss">`。通过 `vue({ base: html({ nestedLanguages }) })` 传入自定义嵌套语言列表即可覆盖常见 Vue SFC 区块写法。
- **Alternatives considered**: 自研 Lezer Vue 语法或用 `html()` + 手写 `parseMixed`。被否决，自研维护成本高且易漏边界场景，官方 `@codemirror/lang-vue` 已提供标准 `base` 扩展点。

## 3. Vue 模板标签、属性与 CSS Token 的主题配色补全

- **Decision**:
  1. 在 `editor-engine.ts` 中扩展补充高亮器（基于 `tagHighlighter`），为 `tags.tagName` 输出 `tok-tagName`，为 `tags.attributeName` 输出 `tok-attributeName`（同时保留既有的 `tags.function(...)` -> `tok-function`）。
  2. 在 `editable-document.tsx` 的 `EDITOR_STYLE_CSS` 中补充 `.tok-tagName`、`tok-attributeName`、`tok-propertyName`、`tok-labelName`、`tok-meta`、`tok-variableName2`、`tok-invalid` 到宿主现有 `--shiki-token-*` CSS 变量的映射。
- **Rationale**:
  - `@lezer/highlight` 内置的 `classHighlighter` 虽通过继承链将 `tags.tagName` / `tags.attributeName` 分别归入 `tok-typeName` / `tok-propertyName`，但缺少独立语义类使 HTML/Vue 属性名与标签名可独立着色，导致 `<template>` 属性名与 CSS/JS 属性混用同一类且部分常见标记（如 `tok-propertyName`、`tok-literal`、`tok-labelName`）在 `EDITOR_STYLE_CSS` 中无样式规则。
  - 宿主 `@deepseek-ai/dsh-client-ui-theme` 在明暗主题下完整提供了 `--shiki-token-keyword`、`--shiki-token-parameter`、`--shiki-token-constant`、`--shiki-token-string`、`--shiki-token-function`、`--shiki-token-link`、`--shiki-token-punctuation`、`--shiki-token-comment` 等变量。将 `tok-meta` 映射至 `--shiki-token-keyword`，`tok-tagName`、`tok-literal`、`tok-labelName`、`tok-namespace` 与 `tok-variableName2` 映射至 `--shiki-token-constant`，`tok-attributeName` 映射至 `--shiki-token-parameter`，`tok-propertyName` 与 `tok-url` 映射至 `--shiki-token-link`，可使 `.vue` 三大区块与已有 HTML/CSS/TS/JS 代码在明暗主题下均获得清晰且层次分明的语义着色。
- **Alternatives considered**: 不改 `tagHighlighter` 与 CSS 映射。被否决，实测会导致 Vue `<template>` 中标签名与 HTML 属性仍显示为默认正文色，违背完整高亮要求。

## 4. 构建与打包影响评估

- **Decision**: 保持 `tsdown.config.ts` 的 `PLATFORM_MODULES` 不变，仅在 `devDependencies` 新增 `@codemirror/lang-vue` 并更新 `pnpm-lock.yaml`。
- **Rationale**: 浏览器构建规则将所有非 `PLATFORM_MODULES` 的依赖内联打包进 `dist/client.js`，与仓库既有 `@codemirror/lang-*` 语言包处理方式完全一致，不影响宿主共享实例和 `package-pack` 文件清单。
