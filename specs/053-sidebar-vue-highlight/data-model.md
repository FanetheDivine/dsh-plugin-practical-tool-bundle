# Data Model: 右侧文件栏 Vue 代码语法高亮修复

**Feature Branch**: `fix/053-sidebar-vue-highlight`
**Created**: 2026-12-16

本次缺陷修复不涉及服务端持久化模型或接口协议变更，仅涉及前端语言解析与语法高亮标记映射模型。

## 1. 语言解析条目 (`ResolvedEditorLanguage`)

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `label` | `string` | 显示在编辑区及 Diff 顶栏的小写语言标识；`.vue`（不区分大小写）固定返回 `'vue'` |
| `extension` | `Extension` | CodeMirror 6 语言支持扩展；`.vue` 返回由 `vue({ base })` 构建的复合语言支持 |

### Vue SFC 嵌套区块解析映射

| 区块与属性条件 | 嵌套解析器 |
| --- | --- |
| `<template>` 内容及 `v-*` / `:` / `@` 属性表达式、`{{ }}` 插值 | `@codemirror/lang-vue`（模板指令 + JS 表达式解析器） |
| `<script>`（无 `lang` 或 JS） | `javascriptLanguage.parser` |
| `<script lang="ts">` / `<script lang="mts">` | `typescriptLanguage.parser` |
| `<script lang="jsx">` | `jsxLanguage.parser` |
| `<script lang="tsx">` | `tsxLanguage.parser` |
| `<style>`（默认 CSS）及 `<style lang="scss\|sass\|less\|postcss">` | `cssLanguage.parser` |

## 2. 补充语法标记与主题变量映射

| Lezer Tag | 输出 CSS 类名 | 映射宿主 CSS 变量 | 典型命中元素 |
| --- | --- | --- | --- |
| `tags.tagName` | `tok-tagName` | `--shiki-token-constant` | `<template>`、`<div>`、`<script>`、`<style>`、组件标签名 |
| `tags.attributeName` | `tok-attributeName` | `--shiki-token-parameter` | `class`、`lang`、`scoped`、`ref` 等属性名 |
| `tags.propertyName` | `tok-propertyName`（已有 `classHighlighter`） | `--shiki-token-link` | CSS 属性（`color`、`display`）与 JS 对象成员 |
| `tags.labelName` / `tags.special(tags.variableName)` | `tok-labelName` / `tok-variableName2` | `--shiki-token-constant` | CSS `#id` 选择器与特殊标识符 |
| `tags.meta` | `tok-meta` | `--shiki-token-keyword` | CSS `@media` / `@import` 等元指令 |
| `tags.function(...)` | `tok-function`（既有规则） | `--shiki-token-function` | 函数声明与调用 |
