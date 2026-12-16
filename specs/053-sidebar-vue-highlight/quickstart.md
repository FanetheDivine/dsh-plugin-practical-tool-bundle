# Quickstart: 右侧文件栏 Vue 代码语法高亮验证

**Feature Branch**: `fix/053-sidebar-vue-highlight`
**Created**: 2026-12-16

## 前置条件

1. 在 worktree 根目录完成依赖安装：`pnpm install`
2. 构建最新产物：`pnpm build`

## 自动化验证命令

```bash
pnpm format
pnpm check
pnpm build
```

预期结果：
- `pnpm check`（类型检查、Biome lint、源码测试 `test:code`）全部通过，覆盖：
  - `.vue` 与 `.VUE` 扩展名识别为 `vue` 语言。
  - Vue 单文件组件包含 `<template>`（含指令与 `{{ }}` 插值）、`<script setup lang="ts">` 与 `<style scoped lang="scss">` 时产生完整语法树高亮标记（含 `tok-tagName`、`tok-attributeName`、`tok-keyword`、`tok-string`、`tok-function`、`tok-propertyName` 等）。
  - `EditableCodeEditor` 实例化及 Diff 左右两栏渲染 `.vue` 时高亮类名和样式完整存在。
- `pnpm build` 生成最新 `dist/client.js` 并通过 `test:dist` 产物测试。

## 真实宿主端到端验证（如运行 DSH 实机验证）

1. 在目标工作区准备一个包含 `<template>`（带 `v-if`、`@click`、`:class`、`{{ count }}`）、`<script setup lang="ts">` 和 `<style scoped lang="scss">` 的 `.vue` 文件。
2. 启用「右侧文件栏增强」后，在右侧文件栏打开该 `.vue` 文件。
3. 确认：
   - 顶栏左下语言标识显示 `vue`。
   - `<template>` 标签名、属性与指令、插值表达式、`<script setup lang="ts">` 语句以及 `<style scoped lang="scss">` 选择器与属性均以彩色语法高亮渲染。
   - 在编辑器中继续输入模板标签与 TypeScript 代码时，高亮实时刷新且可正常保存（`Ctrl/Cmd+S`）。
   - 触发外部文件修改冲突并打开 Diff 视图后，左右两栏均保留 `.vue` 语法高亮。
   - 在浅色与深色主题间切换，高亮颜色均清晰可读。
