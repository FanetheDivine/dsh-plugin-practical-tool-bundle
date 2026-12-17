# Implementation Plan: 悬停 @ 按钮贴近名称并呈绿色

**Branch**: `fix/061-hover-at-position` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/061-hover-at-position/spec.md`

**Status**: Approved

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-18

- [D-001] Q: “@ 符号在 hover 时展示为绿色”中的 hover 指悬停文件/文件夹行，还是鼠标移到 @ 按钮自身？ -> A: 鼠标移到 @ 按钮上时展示绿色；行悬停仅让 @ 出现并保持原有次级颜色。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主行内主操作元素结构与成功色令牌；实机测试保留运行现场供用户查看

## Summary

将右侧文件树悬停 @ 按钮从行容器末尾移入行主操作按钮内、紧跟名称文本之后，通过宿主行内 `gap` 保持小间距，使 @ 始终位于名称右侧且不挤到行最右侧。鼠标移到 @ 按钮上时，颜色改用宿主成功色主题令牌显示绿色。

## Technical Context

**Language/Version**: TypeScript，项目现有构建配置

**Primary Dependencies**: 宿主右侧文件树 DOM 结构、`--dsw-*` 主题令牌；不新增依赖

**Storage**: N/A

**Testing**: Vitest 单测 `tests/client-sidebar-hover-mention.test.ts`；`pnpm check`；真实 DSH 实机检查

**Target Platform**: DSH 客户端（`@deepseek-ai/dsh@0.3.0-rc.2`），深色与浅色主题

**Project Type**: DSH 插件前端 DOM 增强

**Performance Goals**: 不新增持续轮询或高频监听；沿用现有 `MutationObserver` 与事件委托

**Constraints**: 不修改宿主文件树 Factory；不改变名称、图标与展开箭头布局；按钮在名称过长时保持可用

**Scale/Scope**: 单个模块 `src/client/sidebar-file-tools/hover-mention.ts` 与对应单测、技术文档

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- I. 宿主依赖版本：不新增或变更 `@deepseek-ai/*` 依赖，通过。
- II. 测试同步：同步更新 `tests/client-sidebar-hover-mention.test.ts`，覆盖按钮位置、绿色样式与事件隔离；通过。
- III. 文档结构：更新 `docs/how-it-works.md` 的悬停引用机制与 `docs/known-risks.md` 的宿主 DOM 依赖；用户可见行为不改变功能入口，README 与 locale 无需修改；通过。
- IV. 质量门禁：完成后运行 `pnpm format && pnpm check`；通过。
- V. 公开引用：文档与规格只使用仓库内路径；通过。
- VI. 前端 UI 风格：沿用现有 DOM 增强与微调方式，绿色使用宿主 `--dsw-alias-state-success-primary` 令牌；通过。

## Project Structure

### Documentation (this feature)

```text
specs/061-hover-at-position/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
src/client/sidebar-file-tools/hover-mention.ts
tests/client-sidebar-hover-mention.test.ts
docs/how-it-works.md
docs/known-risks.md
```

**Structure Decision**: 仅修改现有悬停 @ 控制器、单测与两篇技术文档，不新增模块与接口。

## Complexity Tracking

无宪章偏离。
