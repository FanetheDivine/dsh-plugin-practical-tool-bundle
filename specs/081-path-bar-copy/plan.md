# Implementation Plan: 顶部路径栏常驻输入与选区复制

**Branch**: `fix/081-path-bar-copy` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/081-path-bar-copy/spec.md`

**Status**: Approved

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-20

- [Clarification] 常驻挂载方案：在 `installPathBarEdit` 中复用 `editable-document.tsx` 的作用域化 DOM 观察模式（监听 `[data-rightbar-col]` 及其父容器浅层与 `document.body` 浅层），自动为现有与后续出现的 `[data-files-path]:not([data-files-entry])` 和 `[data-textpreview-path]` 隐藏原标签并紧邻其前挂载 `[data-dsh-sft-path-edit]` React 输入框。
- [Clarification] 样式两态对齐：`[data-dsh-sft-path-edit] > span` 未聚焦时使用透明背景与 `1px solid transparent` 边框，悬停展示 `--dsw-alias-interactive-bg-hover`，`:focus-within` 展示 `--dsw-alias-bg-layer-1` 与 `--dsw-alias-state-business-primary` 边框。
- [Clarification] 重置时机：`PathBarEditor` 在 `Enter` 提交完成、`Escape` 取消、`onBlur`、原节点路径变更以及 `onFocus` 且值与当前路径不同步时将输入框值重置为当前路径；挂载与正常聚焦时保留浏览器的原生选区与光标位置。

## Review Record

- 2026-12-20 | Decision: Approved | Scope: current full document | Open items: none | Risks: 真实宿主拖拽选区与复制链路待实机确认

## Summary

重构 `src/client/sidebar-file-tools/path-bar-edit.tsx`，将顶部路径栏从「点击后切换为 `Input`」改为「常驻渲染 `Input` 并保留原路径栏两态样式」：

1. 样式层面保持未聚焦透明无边框、悬停高亮、聚焦主色边框与 `26px` 紧凑全宽排版，并增加相邻隐藏规则保证原 `PathLabel` 不重复占位。
2. 挂载层面以收敛在 `[data-rightbar-col]` 的观察器替代全局 `click` 拦截，自动同步文件浏览页与文档预览页顶部路径栏的新增、路径更新与销毁清理。
3. 交互层面移除挂载强制 `focus()` 与 `setSelectionRange(end, end)`，在 `Enter` 提交完成、`Escape` 取消并失焦、`onBlur`、路径属性变更及聚焦发现值偏离时将输入值重置为当前路径。
4. 同步更新 `tests/client-sidebar-file-ops.test.ts`、`docs/how-it-works.md` 与 `CHANGELOG.md`。

## Technical Context

**Language/Version**: TypeScript 6 / ESM（Node >= 24.9.0）

**Primary Dependencies**: `react`、`react-dom/client`、`@deepseek-ai/dsh-client-ui-primitives`（`Input`）

**Storage**: N/A（DOM 与 React 组件受控状态）

**Testing**: Vitest（`pnpm test:code`、`pnpm test:dist`）+ Biome（`pnpm lint`）+ TypeScript（`pnpm typecheck`）+ 打包校验（`pnpm run full-check`）

**Target Platform**: DSH Web / Desktop 前端客户端（浏览器环境）

**Project Type**: DSH 插件包（浏览器前端按需分包 `client.sidebar-file-tools.js`）

**Performance Goals**: DOM 观察器收敛至 `[data-rightbar-col]`，禁止对 `document.body` 注册 `subtree: true`，忽略 `[data-dsh-sft-path-edit]` 内部变动

**Constraints**: 保留原 `[data-files-path]:not([data-files-entry])` DOM 节点及 `title` 属性供 `file-shortcuts.ts`、`hidden-files.ts` 与 `inline-tree-input.tsx` 使用；不修改 `submitPathBarNavigation` 跳转语义

**Scale/Scope**: 1 个前端核心模块（`src/client/sidebar-file-tools/path-bar-edit.tsx`）、1 个测试文件（`tests/client-sidebar-file-ops.test.ts`）、2 个文档文件（`docs/how-it-works.md`、`CHANGELOG.md`）

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结果 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不新增或修改任何 `@deepseek-ai/*` 依赖 |
| II. 测试同步 | PASS | 在 `tests/client-sidebar-file-ops.test.ts` 更新样式、常驻挂载、观察器作用域、值重置与清理测试 |
| III. 文档结构 | PASS | 同步更新 `docs/how-it-works.md` 路径栏说明与 `CHANGELOG.md` 未发布条目 |
| IV. 质量门禁 | PASS | 实施后运行 `pnpm format && pnpm run full-check` |
| V. 公开引用 | PASS | 全部文件仅包含仓库内路径与占位路径 |
| VI. 前端 UI 风格 | PASS | 复用 `@deepseek-ai/dsh-client-ui-primitives` `Input` 与 `--dsw-alias-*` 主题令牌，两态外观与原路径栏一致 |

## Project Structure

### Documentation (this feature)

```text
specs/081-path-bar-copy/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── tasks.md
└── checklists/
    └── requirements.md
```

### Source Code (repository root)

```text
src/client/sidebar-file-tools/
└── path-bar-edit.tsx                 # 常驻路径输入框组件、两态样式与作用域观察控制器

tests/
└── client-sidebar-file-ops.test.ts   # 路径栏常驻挂载、选区与重置逻辑、样式与观察器单测

docs/
└── how-it-works.md                   # 同步「文件能力增强」路径栏机制描述

CHANGELOG.md                          # 补充本次修复条目
```

**Structure Decision**: 沿用 `src/client/sidebar-file-tools/path-bar-edit.tsx` 单模块承载样式、组件与 DOM 挂载同步，不改动 `dir-browser-tab.tsx` 与宿主交互点，确保向后兼容与最小改动面。

## Complexity Tracking

无宪章偏离项。
