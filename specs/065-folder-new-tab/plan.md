# Implementation Plan: 文件夹在新 Tab 打开

**Branch**: `065-folder-new-tab` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/065-folder-new-tab/spec.md`

**Status**: Approved

**Note**: 用户指示后续自行实现并实机测试，保留现场供用户实际审查。

## Open Decisions

无。

## Clarifications

### Session 2026-12-18

- [Exploration] 宿主目录行使用 `li[data-files-entry="directory"][data-files-path]`，主操作按钮绑定展开切换；`sidebarRight.openTabIn` 打开 `multiple: true` 的目录浏览 Tab，`sidebarRight.focus(tabId)` 聚焦已有 Tab，Tab 导航参数保存在 `tabDomain.occurrence().navigation.getSnapshot().params`。
- [Exploration] `ctx.contextMenus` 的 `directory` 目标同时用于目录行、页面顶部路径标签与空白区域，需要用 DOM 来源区分。
- [Exploration] 现有 `/ops/resolve` 与 `formatOpsError` 可复用做目标目录存在性与可访问性校验及本地化错误提示。
- [User] 2026-12-18 用户指示自行实现、执行实机测试并保留现场供其审查，视为批准当前计划进入实施。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主文件树行 DOM 属性、`contextMenus` 目标来源与 `sidebarRight.tabDomain` 导航参数读取，宿主升级时需同步核对；实机验证后保留现场供用户审查

## Summary

在「右侧文件栏增强」中对子文件夹行增加两种打开入口：右键菜单「在新tab打开」与 Ctrl/Cmd+左键点击。两个入口统一调用打开逻辑：当前会话已有以该文件夹为根的目录浏览 Tab 时聚焦该 Tab，否则校验目标有效后新建目录浏览 Tab。文件行、工作区根目录、页面顶部路径标签与文件树空白区域不提供该操作；功能行停用或卸载后完整清理。

## Technical Context

**Language/Version**: TypeScript，React TSX，Node.js 24

**Primary Dependencies**: `@deepseek-ai/dsh-client-ui-primitives`、宿主 `ctx.contextMenus`、`ctx.sidebarRight`、`ctx.sidebarRightTabs`

**Storage**: 无新增持久化；仅模块级菜单来源瞬时状态

**Testing**: Vitest（`tests/client-sidebar-file-ops.test.ts` 等）与 `pnpm check`

**Target Platform**: DSH 浏览器客户端与真实桌面宿主

**Project Type**: DSH 插件包，前端子插件 `src/client/sidebar-file-tools/`

**Performance Goals**: 菜单打开与 Tab 聚焦即时响应；仅在未命中已有 Tab 时发一次路径校验请求

**Constraints**: 复用宿主上下文菜单、DOM 行标记与原生目录浏览 Tab；不改动 DSH 原生 UI 结构

**Scale/Scope**: 仅「右侧文件栏增强」功能行

## Constitution Check

- 原则 II 测试同步：将新增与更新 `tests/client-sidebar-file-ops.test.ts`，覆盖菜单来源过滤、Ctrl/Cmd 点击、已有 Tab 聚焦、错误提示与清理，并做真实宿主端到端验证。
- 原则 III 文档同步：更新 `README.md`、`src/client/locales.ts`、`docs/how-it-works.md`、`docs/known-risks.md`，并补充对应行的元数据说明。
- 原则 IV 质量门禁：实现后运行 `pnpm format && pnpm check` 与 `pnpm build`。
- 原则 V 公开引用：文档与代码不引入本机绝对路径。
- 原则 VI 前端 UI 风格：复用宿主上下文菜单、图标组件与目录浏览 Tab，不新增独立组件样式。
- 结果：通过。

## Project Structure

### Documentation (this feature)

```text
specs/065-folder-new-tab/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── spec.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
src/client/locales.ts
src/client/sidebar-file-tools/
├── context-menu.tsx      # 子文件夹行菜单项与打开逻辑入口
├── folder-open.ts        # 目录 Tab 查找/打开、菜单来源跟踪与目标校验
├── file-shortcuts.ts     # Ctrl/Cmd+左键点击监听
├── tab-title-and-close.tsx # 扩展 sidebarRight 最小类型（tabDomain）
└── index.tsx             # 装配（必要时复用现有 effect）
tests/client-sidebar-file-ops.test.ts
README.md
docs/how-it-works.md
docs/known-risks.md
```

**Structure Decision**: 全部逻辑留在前端 `sidebar-file-tools` 分包，新增 `folder-open.ts` 承载无 UI 的共享逻辑，菜单与快捷键各自复用。

## Complexity Tracking

无偏差。
