# Implementation Plan: 修复悬停 `@` 位置回归与优化页面监听机制

**Branch**: `fix/067-hover-mention-and-observers` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/067-hover-mention-and-observers/spec.md`

**Status**: Waived

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-18

- 沿用规格阶段确认的 `D-001`（0 额外 DOM 节点与 0 `MutationObserver`）与 `D-002`（长文件名截断与含附加区时 `@` 紧随名称右侧显示并可点击），实现路径在研究阶段通过读取本地宿主源码直接收敛，无新增未决权衡。

## Review Record

- 2026-12-18 | Decision: Waived | Scope: current full document | Open items: none | Risks: 依赖宿主文件树主操作元素内部子元素（图标 + `span` 名称）与 flex 布局约定；热区坐标检测依赖运行时 `getBoundingClientRect` 测量 — 用户明确要求自行实现，豁免停顿审阅。

## Summary

将文件树悬停 `@` 伪元素从行尾 `.accessory::after` 迁移至行主操作元素 `:is(button, span):first-child::after`（保持 `flex: 0 0 auto`，借助宿主 flex `gap` 紧邻名称右侧），配合文档 `pointermove`/`pointerout` 与捕获 `click` 坐标热区判定实现精准悬停变绿与点击引用写入（保持 0 额外 DOM 节点与 0 `MutationObserver`）；同时重构 `editable-document.tsx` 的右侧栏观察器协调逻辑，消除 `document.body` 全子树监听并支持 `[data-rightbar-col]` 延迟挂载与销毁重建后的自动重绑，并同步更新 `docs/how-it-works.md` 与 `docs/known-risks.md`。

## Technical Context

**Language/Version**: TypeScript 5.x（ESM，`tsdown` 打包）

**Primary Dependencies**: `@deepseek-ai/cordis`、宿主 DOM 结构（`FileTree`、`AppFrame`）与 `--dsw-*` 主题令牌；不新增依赖

**Storage**: N/A

**Testing**: Vitest（`tests/client-sidebar-hover-mention.test.ts`、`tests/client-sidebar-file-tools.test.ts`）、`pnpm format && pnpm check`、真实 DSH 实机验证

**Target Platform**: DSH 桌面与 Web 客户端（`@deepseek-ai/dsh@0.3.0-rc.2`）

**Project Type**: DSH 插件前端功能增强（`sidebar-file-tools`）与技术文档

**Performance Goals**: `@` 零文件树 `MutationObserver` 与零 DOM 注入；`pointermove` 仅对树主操作元素本身执行轻量矩形判断；文档协调器零全页 `subtree: true` 监听，隔离聊天区流式输出更新

**Constraints**: 不修改宿主包；保持 0 新增依赖；遵循仓库 `AGENTS.md` 与宪章全部原则

**Scale/Scope**: 涉及 `src/client/sidebar-file-tools/hover-mention.ts`、`src/client/sidebar-file-tools/editable-document.tsx`、对应单测与 `docs/how-it-works.md`、`docs/known-risks.md`

## Constitution Check

- **I. 宿主依赖版本**：不新增或变更任何 `@deepseek-ai/*` 依赖，通过。
- **II. 测试同步（不可协商）**：同步更新 `tests/client-sidebar-hover-mention.test.ts` 与 `tests/client-sidebar-file-tools.test.ts`，覆盖热区位置、悬停变绿、点击隔离、无 `body` 深层监听与容器重建重绑，并在真实 DSH 宿主端到端验证，通过。
- **III. 文档结构**：同步更新 `docs/how-it-works.md`（修正过时描述）与 `docs/known-risks.md`（同步最新伪元素宿主结构与观察器收敛说明），无跨文档复述，通过。
- **IV. 质量门禁**：实施后运行 `pnpm format && pnpm check`，通过。
- **V. 公开引用**：全部跟踪文件仅含仓库内路径或公网 URL，不含本机绝对路径，通过。
- **VI. 前端 UI 风格**：沿用宿主文件树 `gap` 间距、`--dsw-alias-label-tertiary` 与 `--dsw-alias-state-success-primary` 主题令牌及 `--dsw-font-xxxs-strong-11` 字体令牌，无宿主组件偏离，通过。

## Project Structure

### Documentation (this feature)

```text
specs/067-hover-mention-and-observers/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
src/client/sidebar-file-tools/hover-mention.ts
src/client/sidebar-file-tools/editable-document.tsx
tests/client-sidebar-hover-mention.test.ts
tests/client-sidebar-file-tools.test.ts
docs/how-it-works.md
docs/known-risks.md
```

**Structure Decision**: 仅在现有文件树悬停 `@` 模块、文档编辑器协调器、对应单测与技术文档中修改，不新增模块或外部接口。

## Complexity Tracking

无宪章偏离。
