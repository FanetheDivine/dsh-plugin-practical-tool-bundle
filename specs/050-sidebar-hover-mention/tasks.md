---
description: "Task list for 右侧文件树悬停 @ 添加到对话 (050-sidebar-hover-mention)"
---

# Tasks: 右侧文件树悬停 @ 添加到对话

**Input**: Design documents from `/specs/050-sidebar-hover-mention/`

**Prerequisites**: `plan.md` (Waived), `spec.md` (Waived), `research.md`, `data-model.md`, `quickstart.md`

**Commit Rule**: 每个阶段对应一个独立 commit，并在提交前通过 `pnpm format && pnpm check`。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件，无未完成依赖）
- **[Story]**: 对应规格中的用户故事编号（`[US1]` 至 `[US3]`）

---

## Phase 1: Foundational (文案、提及拼写与宿主引用写入)

**Purpose**: 建立本地化文案、引用拼写、会话定位与宿主引用写入能力

- [x] T001 [P] 在 `src/client/locales.ts` 新增中英文悬停 @ 按钮、提示、不可用与失败文案
- [x] T002 [P] 新建 `src/client/sidebar-file-tools/hover-mention.ts`，实现路径末段、`@` 提及拼写、引用芯片构造、会话 id 解析与宿主输入框引用写入
- [x] T003 新建 `tests/client-sidebar-hover-mention.test.ts`，覆盖文件与文件夹提及拼写、引号与非法字符、宿主 `addReferences` 载荷与焦点、不可用与失败分支

**Checkpoint**: 基础能力单测通过并提交 Phase 1 commit

---

## Phase 2: User Story 1 + User Story 2 (悬停按钮与原生右键共存)

**Goal**: 文件与文件夹行悬停显示 @ 按钮，点击在光标处写入宿主引用芯片；原生右键「添加到对话」保持不变

**Independent Test**: 在模拟 DOM 中悬停文件与文件夹行并点击按钮，校验按钮注入、点击插入、禁用态、宿主服务调用、右键监听未改动与卸载清理

- [x] T004 [US1] 在 `src/client/sidebar-file-tools/hover-mention.ts` 实现样式注入、行扫描、按钮注入、文档事件委托、悬停可用态同步、`MutationObserver` 与卸载清理
- [x] T005 [US1] 在 `src/client/sidebar-file-tools/index.tsx` 通过 `ctx.effect` 装配 `installHoverMentionEnhancement`
- [x] T006 [US1] [US2] 扩展 `tests/client-sidebar-hover-mention.test.ts`，覆盖行悬停仅显示、点击不触发打开或折叠、点击插入与禁用态、原生右键行为未改动、搜索/重渲染后补齐及卸载无残留

**Checkpoint**: 前端行为与单测通过并提交 Phase 2 commit

---

## Phase 3: User Story 3 + Polish (多入口、文档与实机验证)

**Goal**: 覆盖全部右侧文件树入口，同步用户文档，完成全量检查、构建与真实 DSH 实机验证并保留现场

**Independent Test**: 全量检查与构建通过；真实 DSH 中悬停文件与文件夹、点击插入、原生右键光标插入、无控制台错误，并保留运行现场供人工确认

- [x] T007 [P] [US3] 更新 `README.md` 与 `rows/sidebar-file-tools/locale/zh.json`、`rows/sidebar-file-tools/locale/en.json`
- [x] T008 [P] [US3] 更新 `docs/how-it-works.md` 与 `docs/known-risks.md`
- [x] T009 [US3] 扩展 `.dsh/skills/real-device-test/scripts/browser-test.mjs` 覆盖悬停 @ 按钮、点击光标插入与原生右键「添加到对话」
- [x] T010 运行 `pnpm format && pnpm check && pnpm build`
- [x] T011 [US3] 按 `quickstart.md` 完成真实 DSH 实机验证，保留 GUI 进程、隔离 profile、结果文件与截图

**Checkpoint**: 全量检查、构建与实机验证通过并提交 Phase 3 commit

---

## Dependencies & Execution Order

- Phase 1 无前置依赖，完成 `hover-mention.ts` 纯函数与宿主写入能力。
- Phase 2 依赖 Phase 1 的 `hover-mention.ts` 与文案键。
- Phase 3 依赖 Phase 2 的前端功能；文档任务 T007 与 T008 可并行。
- 实机验证 T011 依赖构建 T010 与浏览器用例 T009。

## Parallel Example

```bash
# Phase 1 并行任务
Task: "在 src/client/locales.ts 新增中英文悬停 @ 文案"
Task: "新建 src/client/sidebar-file-tools/hover-mention.ts 基础能力"

# Phase 3 并行文档任务
Task: "更新 README.md 与 rows/sidebar-file-tools/locale/*.json"
Task: "更新 docs/how-it-works.md 与 docs/known-risks.md"
```

## Implementation Strategy

先完成 Phase 1 基础能力与单测，再完成 Phase 2 悬停按钮控制器与装配，最后同步文档、扩展实机用例并完成全量检查与真实宿主验证。实机验证后保留现场，不结束 GUI 进程，不删除隔离 profile。
