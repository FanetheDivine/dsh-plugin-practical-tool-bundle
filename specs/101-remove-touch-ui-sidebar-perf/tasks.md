# Tasks: 移除 mobile-touch-ui 功能行并在性能优化中关闭侧边栏打开渐变

**Input**: Design documents from `/specs/101-remove-touch-ui-sidebar-perf/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/status-route.md`, `quickstart.md`

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Phase 1: Setup

**Purpose**: 准备当前 worktree 的本地依赖环境

- [X] T001 在当前 worktree 运行 `pnpm install --offline` 链接工作区依赖并核对工作区状态

---

## Phase 2: User Story 1 - 移除 mobile-touch-ui 功能行与相关资产 (Priority: P1) 🎯 MVP

**Goal**: 从代码、构建配置、元数据、文档、测试与 npm 打包产物中完全移除 `mobile-touch-ui` 行及其路由和资源

**Independent Test**: 运行 `pnpm test:code` 验证 `readRowStatus`、`GET /status`、`startRowWatch` 与 `loadClientChunk` 不包含 `mobile` 键，运行 `pnpm build` 验证产物与 `npm pack --dry-run` 不含 `mobile` 文件与导出

### Tests for User Story 1

> **NOTE: 先更新测试以建立无 `mobile` 约束，再清理对应源码与配置**

- [X] T002 [P] [US1] 删除 `tests/mobile.test.ts`
- [X] T003 [P] [US1] 更新 `tests/row-status.test.ts`，移除 `mobile-touch-ui` 条目及 `status.mobile` 断言，覆盖 8 行可用/不可用/缺失边界
- [X] T004 [P] [US1] 更新 `tests/status-route.test.ts`，移除 `mobile-touch-ui` 样例条目与 `rows.mobile` 断言（依据 `contracts/status-route.md`）
- [X] T005 [P] [US1] 更新 `tests/client-status.test.ts` 与 `tests/client-chunk-loader.test.ts`，移除 `mobile` 行键并把 `client.mobile.js` 失败重试用例替换为现存分包名 `client.perf-optimization.js`
- [X] T006 [P] [US1] 更新 `tests/package-pack.test.ts`，从 `requiredPackedFiles()` 移除 `'assets/mobile.css'`

### Implementation for User Story 1

- [X] T007 [P] [US1] 删除 `src/mobile/index.ts`、`src/client/mobile.ts`、`assets/mobile.css` 与 `rows/mobile/` 目录（`icon.svg`、`locale/zh.json`、`locale/en.json`）
- [X] T008 [P] [US1] 更新 `src/rows.ts`，移除 `MOBILE_CSS_PATH`、`ROW_IDS.mobile`、`RowName` 中的 `'mobile'` 与 `ROW_NAME_TO_ID.mobile`（依据 `data-model.md` 的 `ROW_IDS` 与 `RowName` 8 行映射）
- [X] T009 [US1] 更新 `src/row-status.ts`，从 `readRowStatus` 移除 `mobile` 字段（依赖 T008）
- [X] T010 [US1] 更新 `src/client/status.ts`，从 `ChunkKey` 与 `CHUNKS` 移除 `mobile` 与 `client.mobile.js` 挂载项（依赖 T008）
- [X] T011 [P] [US1] 更新 `cordis.patch.yml`，删除 `mobile-touch-ui` 行声明与顶部注释中的「手机大按钮」
- [X] T012 [P] [US1] 更新 `package.json`（删除 `keywords` 中的 `"mobile"` 及 `./mobile`、`./mobile/locale/*.json`、`./mobile/icon` 导出）与 `tsdown.config.ts`（删除 `CLIENT_CHUNKS` 中的 `client.mobile.js` 与 `HOST_ENTRIES.mobile`）

**Checkpoint**: User Story 1 完成并可通过 `pnpm check` 源码与类型验证

---

## Phase 3: User Story 2 - 在「性能优化」中关闭侧边栏打开的渐变与过渡动画 (Priority: P2)

**Goal**: 在 `perf-optimization` 中统一关闭左右侧边栏展开/收起时的渐显（`wide-in`）、宽度、抽屉位移、遮罩透明度与右侧停靠滑动过渡，停用后恢复宿主默认表现

**Independent Test**: 隔离实机运行 `browser-test.mjs` 验证启用 `perf-optimization` 时左右侧边栏在桌面宽屏与窄屏抽屉下的 `transitionDuration === '0s'`、`animationName === 'none'`，停用后移除样式标签并恢复过渡，且 `tests/client-perf-optimization.test.ts` 通过

### Tests & Real-Device Verification Prep for User Story 2

- [X] T013 [P] [US2] 复核 `tests/client-perf-optimization.test.ts` 的 `retainTerminalTabs` 纯函数边界用例，确认无需引入假 DOM 或 CSS 字面值断言
- [X] T014 [P] [US2] 更新 `.dsh/skills/real-device-test/scripts/run-test.mjs`，从 `ROWS` 移除 `mobile` 并把 `'mobile-touch-ui'` 加入 `REMOVED_ROWS`
- [X] T015 [P] [US2] 更新 `.dsh/skills/real-device-test/scripts/browser-test.mjs`：更新 `A3` 状态键为 8 行、把 `B4` 改为校验 `GET /api/dsh-practical-tools/mobile.css` 返回 404 且无 `data-dsh-mobile-css`、把 `C3` 改为验证「性能优化」关闭左右侧边栏（宽屏与抽屉模式）渐显/过渡计算样式及停用恢复

### Implementation for User Story 2

- [X] T016 [US2] 更新 `src/client/perf-optimization.ts` 的 `PERF_OPTIMIZATION_CSS` 与文件头注释，按 `data-model.md` 五组选择器（三栏轨道与手柄、窄屏抽屉与遮罩、左侧边栏根与收起渐隐、左侧边栏展开渐显 `wide` 与窄轨 `railIn`、右侧边栏停靠 `[data-sidebar-right-panel]`）关闭侧边栏渐变与过渡动画
- [X] T017 [P] [US2] 更新 `rows/perf-optimization/locale/zh.json`、`rows/perf-optimization/locale/en.json` 与 `cordis.patch.yml` 的 `perf-optimization` 注释，准确描述关闭左右侧边栏打开渐变与过渡动画

**Checkpoint**: User Story 2 完成并可通过 `pnpm check`

---

## Phase 4: Polish & Cross-Cutting Concerns

**Purpose**: 同步用户与开发者文档、核查宪章测试/脚本约束并完成全量质量门禁与隔离实机验证

- [ ] T018 [P] 更新 `README.md` 与 `AGENTS.md`，删除「手机大按钮」条目并在 `AGENTS.md` 更新功能行说明
- [ ] T019 [P] 更新 `docs/how-it-works.md`、`docs/development.md` 与 `docs/known-risks.md`，移除 `mobile-touch-ui` / `/mobile.css` / `assets/mobile.css` 说明，更新分包数量、文件地图与「性能优化」机制及已知风险选择器
- [ ] T020 [P] 更新 `.dsh/skills/real-device-test/SKILL.md`、`.dsh/skills/real-device-test/references/cases.md` 与 `.dsh/skills/real-device-test/references/pitfalls.md`，同步 8 行状态、404 路由与侧边栏无渐变验证条目
- [ ] T021 对照 `.specify/constitution.md` 原则 II 与原则 VII 审查本次变更的测试与实机脚本合规性
- [ ] T022 运行 `pnpm format && pnpm run full-check`，确认格式化、类型检查、lint、源码测试、全量构建与产物打包测试全部通过（退出码 `0`）
- [ ] T023 按 `specs/101-remove-touch-ui-sidebar-perf/quickstart.md` 执行四重隔离实机测试（`setup-env.sh`、`run-test.mjs`、`gui-up.sh`、`browser-test.mjs`、`gui-down.sh` 并清理临时目录），确认全用例 PASS 且控制台报错数为 `0`
- [ ] T024 更新 `CHANGELOG.md` 的 `Unreleased` 条目并完成最终提交

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: 无前置依赖，需首先完成 worktree 依赖链接。
- **Phase 2 (US1)** 与 **Phase 3 (US2)**: 均依赖 Phase 1 完成；两者改动文件集合互不重叠（仅 `cordis.patch.yml` 各自编辑不同位置），可依次或按职责并行推进，先完成 US1（MVP）。
- **Phase 4 (Polish)**: 依赖 Phase 2 与 Phase 3 完成。

### Within Each User Story

- 先更新或清理对应测试与验证脚本，再执行实现修改。
- 每个实施阶段完成后执行对应检查并提交 git commit，连同勾选 `tasks.md` 对应任务项。
