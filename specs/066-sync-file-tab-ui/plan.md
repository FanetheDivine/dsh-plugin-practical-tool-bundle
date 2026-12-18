# Implementation Plan: 同步自定义文件 Tab UI 至官方文件 Tab

**Branch**: `fix/066-sync-file-tab-ui` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/066-sync-file-tab-ui/spec.md`

**Status**: Approved

## Open Decisions

无。

## Clarifications

### Session 2026-12-18

- 需求澄清已全部完成，参见 [spec.md](./spec.md)（`D-001=B`、`D-002=A`、`D-003=B`）。
- 用户批准规格并授权自行推进实施与实机测试并保留现场，技术方案完全由规格与宿主源码事实唯一确定，无剩余实现待决项。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 对齐 `@deepseek-ai/dsh` `0.3.0-rc.2` 样式实现，宿主未来修改 `.header`/`.body` 令牌时需同步核对

## Summary

将插件自定义文件 Tab（`dsh-sft-dir-browser`）的标签芯片、页面容器、顶栏按钮与文件树外层容器及样式同步至 DSH 官方 `files` Tab（`@deepseek-ai/dsh-client-ui-sidebar-files` `0.3.0-rc.2`），保留「返回工作区」与「刷新目录」按钮且保持 `path-bar-edit` 现有行为不变；同步更新自动化单测后，在真实 DSH 宿主上完成「无插件」「有插件工作区文件夹」「有插件额外打开文件夹」三场景对比实测并保留运行现场。

## Technical Context

**Language/Version**: TypeScript 6.0 / React 19.3 / Node.js >= 24.9
**Primary Dependencies**: `@deepseek-ai/dsh-client-ui-primitives`、`@deepseek-ai/dsh-client-ui-slots`、`@deepseek-ai/dsh-client-ui-sidebar`
**Storage**: N/A（仅前端视图组件与模块级展开态内存缓存）
**Testing**: Vitest（`pnpm check`、`pnpm test:code`、`pnpm test:dist`）+ Playwright 真实 DSH 宿主端到端测试
**Target Platform**: DSH Web / Desktop 右侧栏
**Project Type**: DSH 插件包（多入口后端 + 按需分包前端）
**Performance Goals**: 不引入额外分包体积与 DOM 监听，保持 `client.sft-dir-browser.js` 按需加载
**Constraints**: 严格遵循 `D-001=B`（不新增搜索栏/隐藏开关/外部操作槽位）、`D-002=A`（保留返回工作区按钮并对齐 `28×28` 样式）、`D-003=B`（保留 `path-bar-edit` 现有样式）
**Scale/Scope**: 涉及 `src/client/sidebar-file-tools/dir-browser-tab.tsx`、`src/client/sidebar-file-tools/index.tsx` 与 `tests/client-sidebar-file-ops.test.ts`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

1. **宿主依赖版本（Principle I）**: 通过。未新增或更改 `@deepseek-ai/*` 依赖版本，继续复用 `@deepseek-ai/dsh-client-ui-primitives` 既有 `FileTypeIcon` 导出。
2. **测试同步（Principle II）**: 通过。计划同步更新 `tests/client-sidebar-file-ops.test.ts` 验证新 DOM 结构、芯片组件与 CSS 指标，并在真实宿主完成三场景端到端测试。
3. **文档结构（Principle III）**: 通过。本次为自定义目录浏览 Tab 视觉同步，不改变用户功能清单与路由/文件结构；仅代码注释按单句职责规范同步维护。
4. **质量门禁（Principle IV）**: 通过。变更后运行 `pnpm format && pnpm check && pnpm build`。
5. **公开引用（Principle V）**: 通过。跟踪文件不含本机路径、仓库外相对路径或敏感凭据；实测临时脚本与产物保存在 profile 目录内。
6. **前端 UI 风格（Principle VI）**: 通过。复用 `FileTypeIcon`、`PathLabel`、`Tooltip` 与 `--dsw-*` / `--dsh-*` 官方令牌，容器布局与尺寸 100% 对齐 `FilesBody`、`FileNavigator` 与 `FilesTitle`。

## Project Structure

### Documentation (this feature)

```text
specs/066-sync-file-tab-ui/
├── spec.md              # 规格文档
├── plan.md              # 本实现计划
├── research.md          # 宿主对照调研记录
├── quickstart.md        # 验证与实测指南
├── checklists/
│   └── requirements.md  # 规格质量检查清单
└── tasks.md             # 实施任务清单
```

### Source Code (repository root)

```text
src/client/sidebar-file-tools/
├── dir-browser-tab.tsx  # 对齐页容器、顶栏、按钮、文件树容器样式与芯片组件
└── index.tsx            # 对齐懒加载 DirBrowserTabTitle 芯片图标与排版
tests/
└── client-sidebar-file-ops.test.ts  # 补充目录浏览 Tab 样式与渲染断言
```

**Structure Decision**: 沿用既有单仓结构，不新增文件或拆分子包，直接更新 `dir-browser-tab.tsx`、`index.tsx` 与 `tests/client-sidebar-file-ops.test.ts`。

## Complexity Tracking

无偏离，不适用。
