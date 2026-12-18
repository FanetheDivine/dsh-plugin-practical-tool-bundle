# Tasks: 文件夹在新 Tab 打开

**Feature Branch**: `065-folder-new-tab`
**Input**: `/specs/065-folder-new-tab/spec.md`, `/specs/065-folder-new-tab/plan.md`, `/specs/065-folder-new-tab/research.md`, `/specs/065-folder-new-tab/data-model.md`, `/specs/065-folder-new-tab/quickstart.md`

## Phase 1: Setup

- [X] T001 确认当前分支为 `feat/065-folder-new-tab`，功能目录与规划产物齐全

## Phase 2: Foundational（共享打开逻辑与来源跟踪）

**Goal**: 提供菜单与快捷键共用的文件夹打开逻辑、已有目录浏览 Tab 判定、目标校验与目录行菜单来源状态。
**Independent Test**: 直接调用打开逻辑可聚焦已有目录浏览 Tab 或新建目录浏览 Tab；来源跟踪能识别目录行、文件行与路径标签。

- [X] T002 [P] 扩展 `src/client/sidebar-file-tools/tab-title-and-close.tsx` 的 `SidebarRightLike` 最小类型，增加可选 `tabDomain.occurrence(...).navigation.getSnapshot().params`
- [X] T003 新建 `src/client/sidebar-file-tools/folder-open.ts`：实现目录浏览 Tab 查找与目录参数读取、`openFolderInNewTab`（已有 Tab 聚焦、目标经 `/ops/resolve` 校验后 `openTabIn` 新建并以 `openTab` 兜底）、工作区根目录保护与本地位移提示
- [X] T004 在 `src/client/sidebar-file-tools/folder-open.ts` 实现目录行右键菜单来源跟踪（捕获阶段 `contextmenu` 与 `keydown` 的 `ContextMenu`/`Shift+F10`）与清理函数，导出查询函数供菜单 `resolve` 使用
- [X] T005 [P] 在 `src/client/locales.ts` 为 `zh` 与 `en` 同时增加「在新tab打开」菜单文案及对应英文 `Open in new tab`，保持键集一致
- [X] T006 在 `tests/client-sidebar-file-ops.test.ts` 增加 `openFolderInNewTab` 与菜单来源跟踪单测：已有 Tab 聚焦不新建、未命中经 `/ops/resolve` 校验后新建、校验失败提示错误、根目录不处理、来源识别目录行与清除

## Phase 3: User Story 1 - 右键菜单打开文件夹（P1）

**Goal**: 子文件夹行右键菜单出现「在新tab打开」，非目录行、文件行、根目录路径标签与空白区域不出现。
**Independent Test**: 通过 `installFileOpsContextMenu` 解析目录行与路径标签目标，验证菜单项与执行结果。

- [X] T007 [US1] 在 `src/client/sidebar-file-tools/context-menu.tsx` 注册并清理菜单来源跟踪监听，目录目标仅在工作区根目录以外且来源为目录行时追加 `open-in-new-tab` 动作，并注册对应图标
- [X] T008 [US1] 在 `tests/client-sidebar-file-ops.test.ts` 增加右键菜单用例：子文件夹目录行包含「在新tab打开」、文件行与工作区根目录不包含、非目录行来源（路径标签/空白区域）不包含、点击菜单动作调用打开逻辑聚焦或新建 Tab、停用后菜单贡献与监听清理

## Phase 4: User Story 2 - Ctrl/Cmd+左键打开文件夹（P1）

**Goal**: 目录行主操作按钮上的 Ctrl/Cmd+左键点击打开或聚焦目录浏览 Tab，并阻止宿主切换展开状态。
**Independent Test**: 向文档派发带修饰键的目录行点击、普通点击与文件行点击，验证打开逻辑、展开状态保护与普通点击让位。

- [X] T009 [US2] 在 `src/client/sidebar-file-tools/file-shortcuts.ts` 增加捕获阶段 `click` 监听：仅命中目录行主操作按钮且 `ctrlKey` 或 `metaKey` 为真时阻止默认与冒泡并调用 `openFolderInNewTab`，卸载时移除监听
- [X] T010 [US2] 在 `tests/client-sidebar-file-ops.test.ts` 增加快捷键点击用例：Ctrl 与 Cmd 命中目录行打开/聚焦、普通点击不拦截、文件行与行内编辑态不触发、卸载后监听移除且不改变展开状态

## Phase 5: User Story 3 - 任意文件树位置一致生效（P2）

**Goal**: 原生文件页、目录浏览 Tab 与文档预览旁文件树均通过同一选择器生效。
**Independent Test**: 模拟目录浏览 Tab 内嵌套子目录行与预览旁文件树行，验证两种入口均打开或聚焦对应目录 Tab。

- [X] T011 [US3] 复核并在 `src/client/sidebar-file-tools/folder-open.ts` 与 `src/client/sidebar-file-tools/context-menu.tsx` 补齐跨文件树视图兼容（相对或绝对行路径规范化、会话读取回退）
- [X] T012 [US3] 在 `tests/client-sidebar-file-ops.test.ts` 增加目录浏览 Tab 内子文件夹与文档预览旁文件树用例，覆盖右键与 Ctrl/Cmd+左键一致打开或聚焦

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T013 更新 `README.md`、`docs/how-it-works.md`、`docs/known-risks.md` 及 `rows/`、`locale/` 中受影响的用户可见说明
- [X] T014 运行 `pnpm format && pnpm check && pnpm build`，修复全部失败并确认通过
- [X] T015 在真实 DSH 宿主按 `specs/065-folder-new-tab/quickstart.md` 完成实机验证并保留 profile 与页面现场供用户审查

## Dependencies & Execution Order

- Phase 2 完成后再进入 Phase 3 与 Phase 4；Phase 4 依赖 Phase 2 的 `openFolderInNewTab`。
- Phase 5 依赖 Phase 2 的共享逻辑与 Phase 3/4 的入口。
- Phase 6 依赖前序全部阶段。

## Parallel Opportunities

- T005 文案与 T002 类型可并行。
- Phase 3 与 Phase 4 在 Phase 2 完成后可由不同开发者并行实现与测试。

## Implementation Strategy

先完成共享打开逻辑与来源跟踪，再交付右键菜单（US1）与 Ctrl/Cmd+点击（US2）两个 P1 入口，随后回归多文件树视图（US3），最后同步文档、运行质量门禁与实机验证。
