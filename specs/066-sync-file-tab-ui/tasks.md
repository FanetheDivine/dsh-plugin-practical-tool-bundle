---
description: "Task list for syncing custom file tab UI to official file tab UI"
---

# Tasks: 同步自定义文件 Tab UI 至官方文件 Tab

**Input**: Design documents from `specs/066-sync-file-tab-ui/`
**Prerequisites**: `plan.md` (Approved), `spec.md` (Approved), `research.md`, `quickstart.md`

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Maps to user story (`US1`, `US2`, `US3`)

## Phase 1: Setup

**Purpose**: 确认工作树基线与依赖环境

- [X] T001 确认工作树依赖就绪并运行 `pnpm check` 验证基线通过（`package.json`）

---

## Phase 2: User Story 1 - 额外打开的文件夹 Tab 文件树与外观对齐官方文件 Tab (Priority: P1) 🎯 MVP

**Goal**: 将自定义目录浏览 Tab（`dsh-sft-dir-browser`）的标签芯片、页面容器、顶栏工具按钮与文件树外层容器及样式对齐官方 `files` Tab。

**Independent Test**: 渲染 `DirBrowserTabTitle` 与 `DirBrowserTabBody`，核验 DOM 结构、图标组件、`DIR_BROWSER_CSS` 规则与官方 `FilesTitle`/`FilesBody`/`FileNavigator` 一致，并通过 `pnpm format && pnpm check && pnpm build`。

### Tests for User Story 1

- [ ] T002 [P] [US1] 在 `tests/client-sidebar-file-ops.test.ts` 中新增目录浏览 Tab 芯片、顶栏按钮尺寸、`.dsh-sft-dir-content`/`.dsh-sft-dir-navigator`/`.dsh-sft-dir-body` 容器与 `DIR_BROWSER_CSS` 断言

### Implementation for User Story 1

- [ ] T003 [P] [US1] 在 `src/client/sidebar-file-tools/index.tsx` 中更新懒加载 `DirBrowserTabTitle`，使用 `FileTypeIcon`（`kind="folder"`、`size={16}`）直接渲染于宿主 `.tabTitle` 容器内
- [ ] T004 [US1] 在 `src/client/sidebar-file-tools/dir-browser-tab.tsx` 中对齐 `DirBrowserTabTitle`、`DIR_BROWSER_CSS`（页面字体行高、38px 顶栏、28×28 `.tool` 按钮与 15px 图标、内容区/导航器/滚动区样式）及 `DirBrowserTabBody`（`data-files-content`、`data-files-state="tree"`、`data-files-body`、初始 `loading` 状态与 `delayMs={500}`）
- [ ] T005 [US1] 运行 `pnpm format && pnpm check && pnpm build` 验证源码测试、产物测试与类型检查全部通过

**Checkpoint**: 额外打开文件夹 Tab 代码、样式与自动化测试全部完成并构建出最新 `dist/`。

---

## Phase 3: User Story 2 & 3 - 真实 DSH 宿主三场景实测与现场保留 (Priority: P1)

**Goal**: 在真实 DSH 宿主中完成「无插件工作区文件 Tab」「有插件工作区文件夹 Tab」「有插件额外打开文件夹 Tab」三类对比实测，验证 UI 一致性与零控制台报错，并保留运行中的 GUI 现场供用户实测。

**Independent Test**: 分别在无插件与有插件真实宿主中打开工作区文件 Tab 与额外文件夹 Tab，通过 Playwright 校验布局指标、计算样式、截图与控制台无 error，且保留运行中进程。

- [ ] T006 [US2] 搭建真实 DSH 宿主实测环境（含无插件基准场景与有插件场景），启动并验证基线可用（`.dsh/skills/real-device-test/scripts/`）
- [ ] T007 [US3] 执行覆盖「无插件官方文件 Tab」「有插件工作区文件夹 Tab」「有插件额外打开文件夹 Tab」三场景的 Playwright 对比实测，校验计算样式、DOM 结构、截图对比与零控制台错误，并保留运行中 GUI 现场供用户验收

**Checkpoint**: 三类场景实测全部通过，截图与对比结论齐备，GUI 现场保持运行。

---

## Phase 4: Polish & Final Check

**Purpose**: 公开引用合规检查与最终回归验证

- [ ] T008 核查仓库跟踪文件符合宪章原则 V（无本机路径与凭据泄露）并复跑 `pnpm check && pnpm build`

---

## Dependencies & Execution Order

1. **Phase 1 (Setup)** → **Phase 2 (US1 实现与单测构建)** → **Phase 3 (US2 & US3 真实宿主三场景实测与保留现场)** → **Phase 4 (最终合规与门禁检查)**
2. `T002` 与 `T003` 可并行；`T004` 完成后执行 `T005`；`T006`–`T007` 依赖 `T005` 产出最新 `dist/`。
