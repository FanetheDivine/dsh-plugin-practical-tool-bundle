# Tasks: 升级至 DSH 0.4.0-alpha.2 与直接删除会话

**Input**: Design documents from `specs/114-upgrade-dsh-alpha2/`
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/sweep-api.md`, `quickstart.md`

## Phase 1: Setup

- [X] T001 核对 `package.json`、`pnpm-workspace.yaml` 与目标 `@deepseek-ai/dsh@0.4.0-alpha.2` 传递 peer 版本列表（准备升级清单）

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 将仓库依赖、锁文件与 pnpm 放行清单对齐到 DSH `0.4.0-alpha.2`

- [X] T002 [US1] 更新 `package.json`：`@deepseek-ai/dsh-*` 的 `devDependencies` 设为 `0.4.0-alpha.2`、`peerDependencies` 设为 `>=0.4.0-alpha.2`、移除 `@deepseek-ai/dsh-home-paths`，同步更新 `@deepseek-ai/cordis`（`~4.2.2-alpha.4`）、`@deepseek-ai/cordis-plugin-loader`（`~1.2.2-alpha.4`）与 `@deepseek-ai/schemastery`（`~3.20.2-alpha.4`）
- [X] T003 [US1] 更新 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`，列入 `0.4.0-alpha.2` 及配套传递 `@deepseek-ai/*` 版本并移除旧版本条目
- [X] T004 [US1] 运行 `pnpm install` 与 `pnpm peers check` 更新 `pnpm-lock.yaml` 并验证 `tests/dependency-versions.test.ts` 通过

**Checkpoint**: DSH `0.4.0-alpha.2` 依赖锁文件与 peer 校验就绪

---

## Phase 3: User Story 2 - 修复侧栏文件增强在 DSH 0.4.0-alpha.2 下的工作区作用域解析 (Priority: P1)

**Goal**: 从 `WorkspaceFileScope.roots` 提取本地工作区根目录，恢复相对路径读写、路径解析与根目录保护

**Independent Test**: `pnpm test:code -- tests/sidebar-file-tools-host.test.ts tests/sidebar-file-ops-host.test.ts tests/client-sidebar-file-ops.test.ts`

### Tests for User Story 2

- [X] T005 [P] [US2] 更新并补充 `tests/sidebar-file-tools-host.test.ts` 用例：覆盖 `WorkspaceFileScope.roots`（`host.kind === 'local'`）、空 `roots` 与纯 `exec-host` 绑定下的相对路径读取与写入
- [X] T006 [P] [US2] 更新并补充 `tests/sidebar-file-ops-host.test.ts` 用例：覆盖 `WorkspaceFileScope.roots` 下的 `/ops/resolve`、`rename`/`delete` 工作区根目录保护与纯 `exec-host` 回退
- [X] T007 [P] [US2] 在 `tests/client-sidebar-file-ops.test.ts` 增加 `hostId` 远程目标过滤测试：验证携带 `hostId` 时不返回本地右键菜单项

### Implementation for User Story 2

- [X] T008 [P] [US2] 在 `src/sidebar-file-tools/file-io.ts` 按 `data-model.md` 的 `WorkspaceFileScope.roots`、`WorkspaceFileScope.roots[].host.kind`、`WorkspaceFileScope.roots[].rootDir` 提取本地 `rootDir`
- [X] T009 [P] [US2] 在 `src/sidebar-file-tools/file-ops.ts` 按 `data-model.md` 的 `WorkspaceFileScope.roots`、`WorkspaceFileScope.roots[].host.kind`、`WorkspaceFileScope.roots[].rootDir` 提取本地 `rootDir`
- [X] T010 [P] [US2] 在 `src/client/sidebar-file-tools/context-menu.tsx` 拦截带 `hostId` 的远程文件树目标

**Checkpoint**: `sidebar-file-tools` 兼容 DSH `0.4.0-alpha.2` `WorkspaceFileScope.roots`

---

## Phase 4: User Story 3 - 使用官方接口直接删除会话，不先归档 (Priority: P1)

**Goal**: 直接调用 `WorkspaceRegistry.deleteSession` 删除未置顶与已归档会话，跳过运行中与已打开会话

**Independent Test**: `pnpm test:code -- tests/sweeper.test.ts tests/client-sweeper.test.ts`

### Tests for User Story 3

- [ ] T011 [P] [US3] 重写 `tests/sweeper.test.ts` 用例：验证直接调用 `deleteSession` 且不调用 `archiveSession`、`workspace/session-activity` 活动会话跳过、`keepIds` 保留、后代去重、`WorkspaceUnknownSessionError` / `WorkspaceSessionDeleteOriginError` / `SessionAlreadyOwnedError` / 失败错误分类与 `503` 守卫
- [ ] T012 [P] [US3] 更新 `tests/client-sweeper.test.ts` 用例：验证 `SweepResponse.deleted`、`SweepResponse.skipped`、`SweepResponse.deferred`、`SweepResponse.failed` 解析与结果文案展示

### Implementation for User Story 3

- [ ] T013 [US3] 重写 `src/sweeper/index.ts` 的 `createSweepHandler`：移除 `archiveSession`、手工目录扫描与 `@deepseek-ai/dsh-home-paths`，前置 `workspace/session-activity` 检查并直接调用 `registry.deleteSession(id)`，按 `data-model.md` 输出 `SweepResponse.ok`、`SweepResponse.deleted`、`SweepResponse.skipped`、`SweepResponse.deferred`、`SweepResponse.failed`、`SweepResponse.reasons`、`SweepResponse.deletedIds`、`SweepResponse.skippedIds`、`SweepResponse.deferredIds`、`SweepResponse.failedIds`
- [ ] T014 [P] [US3] 更新 `src/client/locales.ts`：更新清理提示与结果字典，移除 `result.archived`
- [ ] T015 [US3] 更新 `src/client/sweeper.tsx`：移除 `SweepOutcome`/`SweepPayload` 中的 `archived` 分支并同步结果展示

**Checkpoint**: `session-sweeper` 使用官方 `deleteSession` 直接删除会话且全量单测通过

---

## Phase 5: Polish, Real-Device Verification & Release Preparation

- [ ] T016 [P] 同步更新 `docs/how-it-works.md` 与 `docs/known-risks.md`（清理会话机制、路由说明、宿主版本对齐 `0.4.0-alpha.2`）
- [ ] T017 [P] 同步更新 `.dsh/skills/real-device-test/references/cases.md` 与 `.dsh/skills/real-device-test/scripts/browser-test.mjs` 的 B2 响应断言，并补充直接删除会话与 `sidebar-file-tools` 作用域保护实机断言
- [ ] T018 运行测试合规核查与 `pnpm format && pnpm run full-check`（退出码为 0）
- [ ] T019 在隔离 `@deepseek-ai/dsh@0.4.0-alpha.2` 宿主上执行四重隔离 `real-device-test`（`setup-env.sh`、`run-test.mjs`、`gui-up.sh`、`browser-test.mjs`、`gui-down.sh --clean`）

---

## Dependencies & Execution Order

- **Phase 2 (T002–T004)** 依赖 T001，阻塞所有后续验证与编译。
- **Phase 3 (T005–T010)** 与 **Phase 4 (T011–T015)** 可在 Phase 2 完成后并行推进；故事内测试任务先于实现任务。
- **Phase 5 (T016–T019)** 依赖 Phase 3 与 Phase 4 完成。
