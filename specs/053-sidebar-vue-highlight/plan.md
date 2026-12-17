# Implementation Plan: 右侧文件栏 Vue 代码语法高亮修复

**Branch**: `fix/053-sidebar-vue-highlight` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/053-sidebar-vue-highlight/spec.md`

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-16

- [P-001] Q: Vue 单文件组件语法解析采用哪种方案？ -> A: 引入 CodeMirror 官方 `@codemirror/lang-vue` 作为 `devDependencies` 并内联打包进 `dist/client.js`；通过 `vue({ base: html({ nestedLanguages }) })` 补充 `<script lang="tsx|jsx">` 与 `<style lang="scss|sass|less|postcss">` 嵌套语言支持（用户授权自主推进，按最简稳定方案确定）。
- [P-002] Q: 如何确保 Vue `<template>` 标签名、属性名及 `<style>` 属性获得有效着色？ -> A: 在 `editor-engine.ts` 的补充高亮器中增加 `tags.tagName -> tok-tagName`、`tags.attributeName -> tok-attributeName`，并在 `editable-document.tsx` 的 `EDITOR_STYLE_CSS` 中将 `tok-tagName`、`tok-attributeName`、`tok-propertyName`、`tok-labelName`、`tok-meta`、`tok-variableName2` 映射至宿主 `--shiki-token-*` CSS 变量（用户授权自主推进，按与宿主主题一致方案确定）。

## Review Record

- 2026-12-16 | Decision: Waived | Scope: current full document | Open items: none | Risks: 新增 `@codemirror/lang-vue` 会略微增大 `dist/client.js` 产物体积；`<style lang="scss|less">` 使用 `@codemirror/lang-css` 解析器对标准 CSS 属性/嵌套与变量提供高亮，极少数预处理器专有语法可能以常规标记展示 — 用户回复「后续自行推进即可」，按宪章 Governance 豁免审查门禁并推进任务生成与实现验证。

## Summary

在 `src/client/sidebar-file-tools/editor-engine.ts` 中引入 `@codemirror/lang-vue` 并为 `resolveEditorLanguage` 补充 `.vue`（不区分大小写）语言支持，配置对 `<template>`、`<script>`（含 JS/TS/JSX/TSX）和 `<style>`（含 CSS/SCSS/Sass/Less/PostCSS）区块的完整嵌套解析；同时在 `editor-engine.ts` 补充 `tok-tagName` / `tok-attributeName` 标记生成，并在 `src/client/sidebar-file-tools/editable-document.tsx` 中补齐对应 `tok-*` CSS 类到宿主 `--shiki-token-*` 变量的主题映射，使右侧文件栏常规编辑视图与冲突对比 Diff 视图中的 `.vue` 代码在明暗主题下均可完整高亮。

## Technical Context

**Language/Version**: TypeScript 6.0 / ESM & Browser CJS bundle (`target: es2024`, Node.js >= 24.9)
**Primary Dependencies**: `@codemirror/lang-vue`（新增 `devDependencies`）、`@codemirror/lang-html`、`@codemirror/lang-javascript`、`@codemirror/lang-css`、`@codemirror/language`、`@lezer/highlight`、`@codemirror/view`、`@codemirror/state`
**Storage**: N/A（纯客户端编辑器语法高亮配置与样式映射）
**Testing**: Vitest (`pnpm test:code` 与 `pnpm test:dist`)、TypeScript (`tsc --noEmit`)、Biome (`biome check`)
**Target Platform**: DSH Web / Electron 客户端浏览器环境（`dist/client.js`）
**Project Type**: DSH 插件浏览器客户端模块
**Performance Goals**: 仅对打开的文本编辑器实例加载语法高亮扩展，不增加页面初始化延迟；增量解析保持 CodeMirror 6 原生实时输入响应
**Constraints**: `dist/client.js` 必须保持 `PLATFORM_MODULES` external 且内联全部 `@codemirror/*` 依赖；不得引入本机绝对路径或未受控外部请求
**Scale/Scope**: 仅影响「右侧文件栏增强」客户端编辑器引擎与样式表（`editor-engine.ts`、`editable-document.tsx`、`package.json`、`pnpm-lock.yaml` 及对应测试）

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

1. **I. 宿主依赖版本**: PASS。本次不修改任何 `@deepseek-ai/*` 直接或传递依赖版本，仅在 `devDependencies` 新增 `@codemirror/lang-vue` 并由 `tsdown` 内联打包进 `dist/client.js`。
2. **II. 测试同步（不可协商）**: PASS。将在 `tests/client-sidebar-file-tools.test.ts` 中同步新增 `.vue` / `.VUE` 语言识别、SFC 语法树高亮 token（覆盖 `<template>`、`<script setup lang="ts">`、`<style scoped lang="scss">`）、补充 `tok-*` 高亮类名、CSS 样式变量映射以及 `EditableCodeEditor` / Diff 场景验证，并运行 `pnpm build` 执行 `test:dist` 回归打包契约。
3. **III. 文档结构**: PASS。本次为既有功能缺陷修复，无新增功能行或接口/风险变更；`CHANGELOG.md` 将在提交/推送阶段按分支规则维护；新增/修改的函数与常量保持一句话用途注释。
4. **IV. 质量门禁**: PASS。实施完成及文件变更后将运行 `pnpm format && pnpm check` 与 `pnpm build`。
5. **V. 公开引用**: PASS。全部代码、配置、测试与 `specs/` 文档仅包含仓库内路径与公网包名，无任何本机绝对路径或私有 URL。

*Post-Design Re-Check*: 设计阶段产出的 `research.md`、`data-model.md`、`quickstart.md` 均逐条符合上述五项原则，无未记录的偏离。

## Project Structure

### Documentation (this feature)

```text
specs/053-sidebar-vue-highlight/
├── spec.md              # 需求规格（已豁免审查）
├── plan.md              # 技术实现计划（本文件）
├── research.md          # 技术调研与方案决策
├── data-model.md        # 语言解析与语法标记映射模型
├── quickstart.md        # 自动化与端到端验证指南
└── checklists/
    └── requirements.md  # 规格质量检查单
```

### Source Code (repository root)

```text
package.json                                    # devDependencies 新增 @codemirror/lang-vue
pnpm-lock.yaml                                  # 锁定 @codemirror/lang-vue 版本
src/client/sidebar-file-tools/
├── editor-engine.ts                            # 新增 Vue 嵌套语言配置、resolveEditorLanguage('vue') 与 tagName/attributeName 高亮器
└── editable-document.tsx                       # 补充 EDITOR_STYLE_CSS 中 tok-* 到 --shiki-token-* 的主题颜色映射
tests/
└── client-sidebar-file-tools.test.ts           # 新增 .vue 语言识别、SFC 高亮标记、样式映射与 Diff 高亮验证测试
```

## Complexity Tracking

*无宪章偏离。*
