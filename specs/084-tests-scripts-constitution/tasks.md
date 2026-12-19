# Tasks: 迁移插件模板测试体系、隔离实机脚本、轮询脚本与宪章 v3.0.0

**Input**: Design documents from `specs/084-tests-scripts-constitution/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 按实施阶段与用户故事组织，每阶段独立验证并形成一次 commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（涉及不同文件，前置依赖已满足）
- **[Story]**: 所属用户故事（`US1`–`US4`）

## Phase 1: Setup & Foundational（构建单一事实源、exports 修复与发版脚本）

**Purpose**: 导出 `tsdown.config.ts` 单一事实源、修复 `package.json` `exports` 中 10 个错位 `types` 声明及 `release` 脚本顺序、更新 `vitest.config.ts`。

- [X] T001 更新 `package.json`：修正 `./sweeper`、`./reasoning-reset`、`./claude-skills`、`./restart`、`./mobile`、`./official-features`、`./codex-behavior`、`./lite-send-message`、`./sidebar-file-tools`、`./perf-optimization` 的 `exports.*.types` 为 `./dist/<name>/index.d.ts`；将 `scripts.release` 调整为 `pnpm format && pnpm run full-check && npm version patch && node scripts/release-archive.mjs && git push && git push --tags`
- [X] T002 [P] 更新 `tsdown.config.ts`：导出 `HOST_ENTRIES`（对应 `PackageExportsDistTargets` 的 13 个宿主入口）与 `CLIENT_BUNDLE_FILES`（`['client.js', ...CLIENT_CHUNKS.map((c) => c.fileName)]`）作为构建产物单一事实源
- [X] T003 [P] 更新 `vitest.config.ts`：`DIST_TESTS` 仅保留 `['tests/package-pack.test.ts']`，在 `test` 中启用 `clearMocks: true` 与 `restoreMocks: true`

**Checkpoint**: 构建配置、测试配置与 `package.json` `exports` 对齐。

---

## Phase 2: User Story 1 - 重构项目测试体系为纯函数边界单测与单一事实源发布防线 (Priority: P1)

**Goal**: 移除 7 个废弃测试文件，精简 `tests/helpers.ts` 与 `tests/support/primitives.ts`，重构产物新鲜度与最小发布防线，清理全部保留测试中的假 DOM、`renderToStaticMarkup`、CSS 字面值、静态文案与 README、宿主机探测跳过与真实短延时。

**Independent Test**: 运行 `pnpm format && pnpm run full-check`，退出码为 0，零违规断言与假上下文桩。

- [X] T004 [P] [US1] 删除 7 个废弃测试文件：`tests/gui-up.test.ts`、`tests/sync-main.test.ts`、`tests/worktree-extension.test.ts`、`tests/release-archive.test.mjs`、`tests/metadata.test.ts`、`tests/client-bundle.test.ts`、`tests/client-mobile.test.ts`
- [X] T005 [P] [US1] 精简 `tests/helpers.ts`（删除 `makeClientCtx`、`makeMessage`、`textBlock` 及前端桩类型，保留最小后端 `makeCtx` 逆序 `_dispose` 与真注销、`volatile`、`makeConfigFormScope` 与 `makeLoader`）与 `tests/support/primitives.ts`（删除假 JSX 组件桩，仅保留纯类型重导出）
- [X] T006 [US1] 重构 `tests/support/dist-freshness.ts`（由 `HOST_ENTRIES`、`CLIENT_BUNDLE_FILES` 与 `PackageExportsDistTargets` 派生 `expectedBuildProducts(root)` 并导出 `BUILD_INPUT_FILES`、`exportDistTargets()`）、`tests/dist-freshness.test.ts`、`tests/package-pack.test.ts`（包含 `PackageForbiddenPrefixes` 校验，移除 `dist/client.js` 字符串断言）、`tests/pack-report.test.ts` 与 `tests/dependency-versions.test.ts`（改用 `yaml` 解析 `pnpm-workspace.yaml`）
- [X] T007 [P] [US1] 重构前端配置与基础纯逻辑单测：`tests/client-agent-optimization.test.ts`、`tests/client-compaction-config.test.ts`、`tests/client-official-features.test.ts`、`tests/client-restart.test.ts`、`tests/client-sweeper.test.ts`、`tests/client-perf-optimization.test.ts`（清除 `makeClientCtx`、`renderToStaticMarkup`、假 `document`、`triggerStyle`/`PERF_OPTIMIZATION_CSS` 与静态字典断言，保留并补强纯函数边界）
- [X] T008 [P] [US1] 为 `src/client/status.ts` 的 `startRowWatch` 增加可选 `RowWatchEnv` 显式 DI 并重构 `tests/client-status.test.ts`（消除全局 `document`/`window` 桩与真实 `setTimeout` 延时）；清理 `tests/client-selection-info.test.ts` 与 `tests/client-path-bar-edit.test.ts` 中的 `renderToStaticMarkup`、CSS 字面值、`README.md`/元数据断言与假 `MutationObserver`/`createRoot` 桩
- [X] T009 [P] [US1] 重构文件栏相关前端纯逻辑单测：`tests/client-sidebar-hover-mention.test.ts`、`tests/client-sidebar-text-quote.test.ts`、`tests/client-sidebar-file-tools.test.ts`、`tests/client-sidebar-file-ops.test.ts`、`tests/client-editor-shortcut-host.test.ts`（移除假 `document`/`MutationObserver`/`FakeDomElement` 桩、`renderToStaticMarkup`、CSS 源码字面值断言，防抖测试改用 `vi.useFakeTimers()`）
- [X] T010 [P] [US1] 修复后端测试确定性与范围合规：`tests/bash-instead-of-pwsh-probe.test.ts`（移除宿主机 `runIf(win32)` 实机探测）、`tests/bash-instead-of-pwsh.test.ts` 与 `tests/official-features-queue.test.ts`（`setTimeout` 替换为显式异步栅栏）、`tests/sidebar-file-ops-host.test.ts`（消除按权限静默跳过软链接断言）、`tests/codex-behavior.test.ts`（移除提示词原文与自指常量相等断言）

**Checkpoint**: `pnpm format && pnpm run full-check` 退出码为 0。

---

## Phase 3: User Story 2 - 新增克制输出轮询脚本 (Priority: P1)

**Goal**: 在 `.specify/scripts/` 新增 `wait-pr-checks.sh`、`wait-pr-merge.sh` 与 `wait-ci-run.sh`，遵守 `data-model.md` 第 3 节 `PollingScriptConfig` 契约。

**Independent Test**: 在非 TTY 管道下以模拟 `WORKTREE_GH` 验证 3 个脚本的启动输出、变化单行、静默未变周期、瞬时错误重试与终态退出码。

- [X] T011 [P] [US2] 新建 `.specify/scripts/wait-pr-checks.sh`：遵循 `PollingScriptConfig.interval`（默认 `15`）、`maxErrors`（默认 `5`）、`ghBin`（`WORKTREE_GH`）与 `signature` 契约，支持 `no checks reported` 初始空窗与 `fail`/`cancel` 快速失败
- [X] T012 [P] [US2] 新建 `.specify/scripts/wait-pr-merge.sh`：遵循 `PollingScriptConfig` 契约（前 300s 间隔 `10`，之后 `30`），stderr 仅在启动与状态变化时输出单行，stdout 输出终态令牌
- [X] T013 [P] [US2] 新建 `.specify/scripts/wait-ci-run.sh`：遵循 `PollingScriptConfig` 契约（默认间隔 `15`），按 `status` 签名变化输出单行并按 `conclusion` 退出

**Checkpoint**: 3 个轮询脚本在非 TTY 模拟测试中零刷屏且退出码准确。

---

## Phase 4: User Story 3 - 升级实机测试脚本为四重隔离并适配组合包端到端验证 (Priority: P1)

**Goal**: 重构 `.dsh/skills/real-device-test/scripts/` 强制实施 `data-model.md` 第 4 节四重隔离不变量，新增 `gui-down.sh`，预置包含 `README.md`、`src/sample.ts` 与 `notes/hello.txt` 的隔离 `test-workspace`，保持本组合包全部后端与浏览器用例及控制台零报错断言可用。

**Independent Test**: 按 `quickstart.md` 第 3 节运行完整隔离实机端到端测试。

- [X] T014 [US3] 重构 `.dsh/skills/real-device-test/scripts/setup-env.sh`：支持 `--export`，校验 `IsolatedHostCache.root`、`IsolatedRun.dshHome` 与 `IsolatedRun.workspace` 不与 `~/.dsh`、当前仓库或主仓库重叠；安装锁定版本 `0.3.0-rc.2` 独立 `@deepseek-ai/dsh`；将安装日志写入隔离文件并仅输出阶段行；在 `test-workspace` 预置 `README.md`、`src/sample.ts` 与 `notes/hello.txt`
- [X] T015 [P] [US3] 重构 `.dsh/skills/real-device-test/scripts/register-workspace.mjs`（硬校验拒绝 `~/.dsh` 与仓库/worktree 重叠，跨平台路径格式）与新建 `.dsh/skills/real-device-test/scripts/gui-down.sh`（按 `IsolatedRun.guiPid` 精确停止隔离 GUI 进程树并清理 `gui.pid`）
- [X] T016 [US3] 重构 `.dsh/skills/real-device-test/scripts/gui-up.sh`：校验 `IsolatedRun.dshHome` 与 `RDT_DSH_PKG`，跨平台端口探测，Node `spawn(..., { detached: true })` 直接启动隔离 `dsh` 入口并写入 `IsolatedRun.guiPid`，剥离 ANSI 转义序列提取 URL/token，失败或超时自动调用 `gui-down.sh`
- [X] T017 [P] [US3] 重构 `.dsh/skills/real-device-test/scripts/mock-provider.mjs`（强制 `RDT_DSH_PKG`）、`run-test.mjs`（强制隔离校验、版本对齐、组合包根行与九行装载断言）与 `browser-test.mjs`（强制隔离校验、保留本组合包 A3–A4、B1–B8、C1–C8、E1–E3 用例并强化 `console.error` 与 `pageerror` 零报错断言）

**Checkpoint**: 四重隔离实机脚本就绪。

---

## Phase 5: User Story 4 - 升级宪章至 v3.0.0 并同步模板、技能与文档 (Priority: P2)

**Goal**: 升级 `.specify/constitution.md` 至 v3.0.0 并同步 Spec 模板、技能、`docs/` 与实机参考文档，遵循单一文档归属与 `AGENTS.md` 写作规范。

**Independent Test**: 逐文件核查零冲突、零失效引用。

- [X] T018 [US4] 升级 `.specify/constitution.md` 至 v3.0.0：保留原则 I/III/VI 的组合包约束，重构原则 II 为「测试原则」，更新原则 IV 交付门禁为 `pnpm format && pnpm run full-check`，新增原则 VII「脚本输出克制」，在 Governance 增加「Spec 阶段门禁」对照表
- [X] T019 [P] [US4] 同步 `.specify/templates/tasks-template.md`、`.dsh/skills/speckit-tasks/SKILL.md`、`.dsh/skills/speckit-worktree-finish/SKILL.md` 与 `.dsh/skills/release/SKILL.md`
- [X] T020 [P] [US4] 同步 `.dsh/skills/real-device-test/SKILL.md`、`.dsh/skills/real-device-test/references/cases.md`、`.dsh/skills/real-device-test/references/pitfalls.md`
- [X] T021 [P] [US4] 按 `data-model.md` 第 5 节单一归属映射同步 `docs/development.md`、`docs/i18n.md` 与 `docs/known-risks.md`

**Checkpoint**: 治理文档、技能与开发者文档完全对齐。

---

## Phase 6: Polish & Final Verification（收尾与全量实机验证）

**Purpose**: 更新 `CHANGELOG.md`，运行 `pnpm format && pnpm run full-check`、非 TTY 轮询脚本验证与四重隔离真实宿主端到端验证。

- [ ] T022 在 `CHANGELOG.md` 的 `## Unreleased` 下补充本次变更条目
- [ ] T023 运行 `pnpm format && pnpm run full-check` 并核查退出码为 0
- [ ] T024 按 `quickstart.md` 第 2 节执行非 TTY 轮询脚本契约验证，按第 3 节执行四重隔离真实 DSH 端到端实机验证并清理临时运行目录，确认 `~/.dsh` 与项目仓库零污染

---

## Phase 7: Remediation (`I-001`)

**Purpose**: 解决 `issues.md` 中 `I-001` 发现的隔离实机探针写操作环境变量门控问题。

- [X] T025 [US3] (`I-001`) 在 `.dsh/skills/real-device-test/scripts/gui-up.sh` 启动隔离 GUI 时默认注入 `DSH_PRACTICAL_TOOLS_PROBE=1`，并更新 `.dsh/skills/real-device-test/SKILL.md` 说明
- [ ] T026 [US3] (`I-002`) 调整 `.dsh/skills/real-device-test/scripts/browser-test.mjs` 的 `selectWorkspaceDraft()` 排除「添加工作区」菜单项，并将 `E1` 的首次 `probeRequest({ action: 'reset' })` 移至 `selectWorkspaceDraft()` 之前
