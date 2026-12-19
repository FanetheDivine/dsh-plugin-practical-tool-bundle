# Tasks: 插件测试重构与 Spec 宪章治理

**Input**: Design documents from `specs/080-quality-and-governance/`

**Prerequisites**: `spec.md` (`Approved`), `plan.md` (`Approved`), `research.md`, `data-model.md`, `quickstart.md`

**Organization**: Tasks are grouped into sequential, independently verifiable phases. Each phase corresponds to one git commit including updated `[X]` checkboxes.

## Phase 1: 宪章升级与 Spec 流程治理闭环（US5）

**Goal**: 将五项测试核心原则与四项实机隔离要求写入宪章 v3.0.0，并同步修订全部 Spec 模板、`speckit-*` 技能、`AGENTS.md` 与 `docs/development.md`，彻底消除 `Tests are OPTIONAL` 与旧模拟 `ctx` 冲突条款。

**Independent Test**: 逐文件核查宪章、4 份模板、9 个 `speckit-*` 技能与文档，确认口径 100% 一致、无冲突表述且遵守单一归属。

- [X] T001 [US5] 按宪章修订流程将 `.specify/constitution.md` 从 `2.5.0` 升级至 `3.0.0`：重定义原则 II「测试原则（不可协商）」，升级原则 IV 交付门禁为 `pnpm format && pnpm run full-check`，更新顶部 Sync Impact Report
- [X] T002 [P] [US5] 更新 4 份模板 `.specify/templates/spec-template.md`、`.specify/templates/plan-template.md`、`.specify/templates/tasks-template.md`、`.specify/templates/checklist-template.md`：删除全部 `Tests are OPTIONAL` 冲突措辞，新增两层验证标注与 `Test Strategy & Verification Plan` 专节，对齐本仓 `tests/` 目录
- [X] T003 [P] [US5] 同步更新流程技能 `.dsh/skills/speckit-specify/SKILL.md`、`.dsh/skills/speckit-clarify/SKILL.md`、`.dsh/skills/speckit-plan/SKILL.md`、`.dsh/skills/speckit-tasks/SKILL.md`、`.dsh/skills/speckit-analyze/SKILL.md`、`.dsh/skills/speckit-implement/SKILL.md`、`.dsh/skills/speckit-converge/SKILL.md`、`.dsh/skills/speckit-constitution/SKILL.md`、`.dsh/skills/speckit-worktree-finish/SKILL.md`
- [X] T004 [US5] 按单一归属原则同步更新 `AGENTS.md`（明确 `speckit-analyze` 必做条件与交付门禁引用）与 `docs/development.md`（更新测试分层、反模式禁令链接与实机测试入口）

**Checkpoint**: 治理文档与 Spec 流程全部对齐 v3.0.0 宪章，无残留 `Tests are OPTIONAL` 或旧模拟 `ctx` 强制条款。

---

## Phase 2: 删除非插件/低价值测试并重建单一事实源与精简基础设施（US1）

**Goal**: 移除 11 个非插件脚本、静态文本、假 DOM/路由壳测试与废弃桩文件，修复产物新鲜度漏检并精简最小发布防线与共享辅助代码。

**Independent Test**: 运行 `pnpm test:code` 与 `pnpm build`（含 `test:dist`），确认 11 个目标文件已移除、`dist-freshness.ts` 覆盖全部声明入口与分包、`package-pack.test.ts` 与 `dependency-versions.test.ts` 稳定通过。

- [X] T005 [US1] 删除 11 个非插件、静态文本、假 DOM/路由与废弃桩文件：`tests/gui-up.test.ts`、`tests/sync-main.test.ts`、`tests/worktree-extension.test.ts`、`tests/release-archive.test.mjs`、`tests/metadata.test.ts`、`tests/client-bundle.test.ts`、`tests/codex-behavior.test.ts`、`tests/client-mobile.test.ts`、`tests/client-status.test.ts`、`tests/status-route.test.ts`（`tests/support/primitives.ts` 因 `src/client/*.tsx` 顶层导入宿主 UI 包，保留为最小模块隔离桩并于 Phase 5 精简）
- [X] T006 [US1] 在 `tsdown.config.ts` 导出构建产物清单常量（宿主入口名与全部前端按需分包文件名），并清理 `vitest.config.ts` 中废弃的 `primitives` alias 与已删除的 `client-bundle.test.ts`
- [X] T007 [US1] 重构 `tests/support/dist-freshness.ts` 与 `tests/dist-freshness.test.ts`：由 `package.json` `exports` 与 `tsdown.config.ts` 动态派生全部 `.mjs`/`.d.ts`/`dist/client*.js` 产物清单，消除漏检与双写，补强固定配置与嵌套源码过期边界
- [X] T008 [P] [US1] 精简重构 `tests/package-pack.test.ts` 与 `tests/pack-report.test.ts`：移除 `dist/client.js` 源码字符串匹配与模块级跨用例缓存，动态校验全量进出包清单并在失败时输出缺失文件集合，补强 `pack-report` 边界
- [X] T009 [P] [US1] 重构 `tests/dependency-versions.test.ts`：用 `yaml.parse` 替换手写逐行正则解析 `pnpm-workspace.yaml`
- [X] T010 [US1] 精简 `tests/helpers.ts`：删除零引用死代码（`makeMessage`、`textBlock`、`volatile`）、残留 demo 配置表单与缺失 `_setSessions` 注释，仅保留轻量函数测试辅助工具

**Checkpoint**: `pnpm test:code` 不再运行 shell 脚本、README 与假前端壳测试，`test:dist` 精确覆盖全量发布产物。

---

## Phase 3: 重构后端核心函数输入输出与边界测试 — 工具与协调模块（US2 & US3）

**Goal**: 重构 Agent 优化、工作目录、工具 Schema、后台任务等待、Git Bash 替换与简洁模式相关测试为纯函数输入输出与边界测试，消除 `\b` 转义 bug、测 mock 自身、常量复述、宿主机环境探测与真实 `setTimeout` 延时。

**Independent Test**: 单独运行本阶段全部测试文件，均在纯 Node 零环境假设下快速通过。

- [X] T011 [P] [US2] 重构 `tests/agent-optimization.test.ts` 与 `tests/agent-optimization-probe.test.ts`：修复 6 处未转义 `\b` Windows 路径错误，删除常量复述、无意义 `typeof apply`、重型假路由与 25ms `setTimeout` 竞态，强化配置规范化、volatile 解包与探针聚合纯函数边界
- [X] T012 [P] [US2] 重构 `tests/change-workdir.test.ts`：删除测 mock 自身去重逻辑的用例与标点正则，聚焦路径解析、工作区越界校验（POSIX/Windows/MSYS 显式纯输入样本）与 `stripWorkdirFromDescription` 的真实输入输出边界
- [X] T013 [P] [US2] 重构 `tests/slim-tool-schema.test.ts` 与 `tests/job-background-wait.test.ts`：删除静态提示词与常量全文复述、移除未使用死选项，聚焦 schema 参数裁剪（嵌套/required/PTC/幂等）与提示词/工具描述变换边界
- [X] T014 [P] [US3] 重构 `tests/bash-instead-of-pwsh-probe.test.ts` 与 `tests/bash-instead-of-pwsh.test.ts`：删除直接调用本机真实 `probeGitBash()` 的宿主机探测用例、常量文案子串匹配与真实 `setTimeout(5)`，通过显式依赖注入覆盖探测、WSL/rubash 排除、版本校验与沙箱分流纯逻辑边界
- [X] T015 [P] [US2] 重构 `tests/tool-change-coordinator.test.ts`、`tests/lite-preset.test.ts` 与 `tests/lite-send-message.test.ts`：删除静态读 `cordis.patch.yml`/`package.json` 复述、伪 `it.each` 3 平台用例与英文文案复述，将裸 `rejects.toThrow()` 改为精确错误边界断言，补强协调器监听器异常隔离边界

**Checkpoint**: 工具与协调类后端测试全部聚焦函数输入输出与边界，零环境假设、零常量复述、零测 mock 自身。

---

## Phase 4: 重构后端核心函数输入输出与边界测试 — 状态、配置与文件模块（US2 & US3）

**Goal**: 重构行状态、清理会话、重启规划、推理重置、Claude 技能、手机样式、官方功能、压缩配置与侧栏文件主机模块测试，删除全部假 `connection.fetch` 路由胶水、死选项、静默跳过与真实延时。

**Independent Test**: 运行全部后端单元测试，验证快速、确定、跨平台稳定通过且无假 HTTP 路由胶水。

- [X] T016 [P] [US2] 重构 `tests/row-status.test.ts`、`tests/sweeper.test.ts`、`tests/restart.test.ts` 与 `tests/mobile.test.ts`：删除假 `connection.fetch` 路由胶水与全局 `vi.mock('node:fs/promises')`（`src/mobile/index.ts` 仅含 HTTP 路由注册，删除 `tests/mobile.test.ts` 并交由隔离 DSH 实机测试覆盖），聚焦行状态判定优先级、清理执行与保护/截断边界、重启规划纯函数边界
- [X] T017 [P] [US2] 重构 `tests/reasoning-reset.test.ts` 与 `tests/claude-skills.test.ts`：删除常量/默认值全文复述，聚焦失败分类、去推理块、消息投影、项目根查找、frontmatter 解析与技能目录过滤边界
- [X] T018 [P] [US3] 重构 `tests/official-features-state.test.ts`、`tests/official-features-patch.test.ts`、`tests/official-features-queue.test.ts`、`tests/official-features-route.test.ts` 与 `tests/compaction-config.test.ts`：用显式异步栅栏替换 `official-features-queue` 真实 `setTimeout`，移除假路由胶水、死选项与常量复述（已删除无独立纯函数的 `official-features-route.test.ts`），补强 `FIBER_LOADING`、非法 YAML 与压缩参数边界
- [X] T019 [P] [US3] 重构 `tests/sidebar-file-tools-host.test.ts` 与 `tests/sidebar-file-ops-host.test.ts`：删除假 HTTP 路由、死代码与软链接静默跳过，修复 `parseUriListToPaths` 仅验长度的弱断言，补强 `file-io`（含 `HostFsLike` 适配器、版本冲突、非 UTF-8 拒绝）与 `file-ops` 路径校验、文件增删改查和剪贴板解析边界

**Checkpoint**: 全仓后端单元测试彻底摆脱假路由与重型假宿主，全部为高信号确定性函数输入输出与边界测试。

---

## Phase 5: 重构前端纯逻辑函数单元测试（US1, US2 & US3）

**Goal**: 将全部保留的前端测试文件精简重构为纯 Node 下的函数输入输出与边界测试，彻底清除所有手写假 DOM、`renderToStaticMarkup`、复制的 `MockEditorView`、CSS 常量像素匹配、`README.md` 读取、重复字典校验与泄漏的全局 stub。

**Independent Test**: 运行 `pnpm test:code`，确认前端测试全部在纯 Node 环境下毫秒级完成，零假 DOM、零 `renderToStaticMarkup`、零 CSS 字符串匹配。

- [X] T020 [P] [US2] 重构 `tests/client-chunk-loader.test.ts`、`tests/client-language-loader.test.ts`、`tests/client-editor-comment.test.ts` 与 `tests/client-editor-shortcut-host.test.ts`：删除复制的 45 行 `MockEditorView` 与手搓 `FakeElement`，聚焦分包并发去重/缓存/失败重试、10 种语言映射与代次竞态、CodeMirror 状态注释变换与快捷键映射纯函数边界
- [X] T021 [P] [US2] 重构 `tests/client-selection-info.test.ts`、`tests/client-sidebar-text-quote.test.ts` 与 `tests/client-sidebar-hover-mention.test.ts`：删除 `readFileSync('README.md')`、locale 文本测试、`MockEditorView`、`renderToStaticMarkup`、137 行手搓 `FakeNode`、所有 CSS 常量断言与重复 `makeHost`，聚焦选区码点与行列、Markdown 引用反查与格式解析、弹窗坐标与 `@` 提及拼写/几何计算纯函数边界
- [X] T022 [P] [US2] 重构 `tests/client-sidebar-file-tools.test.ts` 与 `tests/client-sidebar-file-ops.test.ts`：删除全部手搓假 DOM、27+ 条 CSS 像素断言、绕过 `ctx.inject` 的伪测试、自指 `loadSpy`、5 次重复菜单桩、`renderToStaticMarkup` 与全局 `fetch` stub，聚焦 `SidebarDraftStore`、`line-diff`、frontmatter/CSV 解析、路径规范化、重命名选区、粘贴来源决策、草稿路径迁移与删除警告格式化纯函数边界
- [X] T023 [P] [US2] 重构 `tests/client-sweeper.test.ts`、`tests/client-restart.test.ts`、`tests/client-official-features.test.ts`、`tests/client-agent-optimization.test.ts`、`tests/client-compaction-config.test.ts` 与 `tests/client-perf-optimization.test.ts`：删除所有 `renderToStaticMarkup`、`triggerStyle` 复述、tautology `request` 用例、`expect(vi.fn).toBeDefined()`、重复字典校验、历史否定断言、手搓 `makeDocument` 与 `console.warn` 原文匹配，聚焦各模块纯状态机、保护链计算、草稿 diff、参数校验与属性保护纯函数边界

**Checkpoint**: 全部 `tests/client-*.test.ts` 均为纯函数输入输出与边界测试，无任何假 DOM 或静态 HTML 断言。

---

## Phase 6: 重构并实跑完全隔离的 DSH 实机端到端测试（US4）

**Goal**: 重构 `.dsh/skills/real-device-test/` 全面落实四项隔离硬约束，补齐覆盖全功能行前后端 HTTP 通信与核心前端交互的实机用例，并在真实隔离 DSH 环境中加载当前插件执行通过。

**Independent Test**: 按 `quickstart.md` 第 3 节运行隔离实机全流程，`run-test.mjs` 与 `browser-test.mjs` 退出码均为 0，且确认 `~/.dsh` 与本仓库零改动。

- [X] T024 [US4] 重构 `.dsh/skills/real-device-test/scripts/setup-env.sh` 与 `.dsh/skills/real-device-test/scripts/register-workspace.mjs`：从 `package.json` 锁定的 `@deepseek-ai/dsh-*` 读取统一版本号并独立安装同版本 `@deepseek-ai/dsh` 至临时缓存（禁用全局 `dsh`），强制隔离 `DSH_HOME`（严禁 `~/.dsh`），在运行目录下创建预置样本文件的专用 `test-workspace`，并在 `register-workspace.mjs` 中强制拒绝仓库及 worktree 路径
- [X] T025 [P] [US4] 更新 `.dsh/skills/real-device-test/scripts/gui-up.sh` 并新增 `.dsh/skills/real-device-test/scripts/gui-down.sh`：严格透传隔离 `DSH_HOME`，将本次测试启动的 GUI PID 写入 `<profile>/gui.pid`，支持通过 `gui-down.sh` 精确清理测试进程
- [X] T026 [US4] 更新 `.dsh/skills/real-device-test/scripts/run-test.mjs`（补齐根行 + 10 功能行含 `perf-optimization`，校验隔离环境变量与非仓库工作区）与 `.dsh/skills/real-device-test/scripts/browser-test.mjs`（补齐全部前后端路由通信与核心前端交互断言，含扫帚二次确认弹层、重启确认取消、官方功能/压缩配置面板、Agent 优化面板、手机视口与侧栏文件工具编辑/选区/增删改查/悬停提及/目录浏览）
- [X] T027 [P] [US4] 同步更新 `.dsh/skills/real-device-test/SKILL.md` 与 `.dsh/skills/real-device-test/references/cases.md`，记录隔离实机约束与更新后的全功能行用例矩阵
- [X] T028 [US4] 在本地执行 `pnpm build` 后按 `quickstart.md` 第 3 节运行隔离 DSH 实机测试（`setup-env.sh` → `run-test.mjs` → `gui-up.sh` → `browser-test.mjs` → `gui-down.sh`），确保全部用例通过且本机 `~/.dsh` 与项目工作区零污染

**Checkpoint**: 真实同版本隔离 DSH 成功加载当前插件并通过全部后端装载、前后端通信与浏览器交互断言。

---

## Phase 7: 最终验收、反模式复查与文档同步

**Goal**: 完成全仓测试质量反模式最终审查、更新 `docs/development.md` 测试文件表与 `CHANGELOG.md`，并确保 `pnpm format && pnpm run full-check` 100% 通过。

- [X] T029 同步更新 `docs/development.md` 中的测试文件列表与文件地图，使其与重构后的 `tests/` 完全一致
- [X] T030 按宪章原则 III 分支规则更新 `CHANGELOG.md`，记录本次测试重构、隔离实机升级与宪章/Spec 流程调整
- [X] T031 执行全仓测试质量反模式最终复查（验证 `tests/` 零 `renderToStaticMarkup`、零 `README.md` 读取、零 CSS 像素字符串断言、零宿主机 `probeGitBash()` 调用、零 shell 脚本测试、零未清理全局 stub）并运行 `pnpm format && pnpm run full-check` 连续验证通过

---

## Phase 8: 宪章收口、通用 Spec 技能清理与文档同步（I-002, I-005）

**Goal**: 将测试细则与 Spec 各阶段测试门禁收口写入 `.specify/constitution.md`，回退不必要的 `speckit-*` 技能与模板修改，仅删除 `Tests are OPTIONAL` 与修正 `speckit-worktree-finish` 门禁引用，并同步修正 `docs/` 与实机参考文档的失效引用。

**Independent Test**: `git diff main -- .dsh/skills/speckit-* .specify/templates/` 仅保留 `speckit-tasks`、`tasks-template.md` 与 `speckit-worktree-finish` 的最小改动；全仓文档零已删测试文件或旧命令引用。

- [X] T032 [US5] 修订 `.specify/constitution.md`（`I-002`）：精简原则 II 措辞（消除堆叠否定），在 Governance 增加「Spec 阶段测试门禁」对照表承载各阶段测试要求，同步更新顶部 Sync Impact Report
- [X] T033 [P] [US5] 回退 7 个通用技能（`speckit-{specify,clarify,plan,analyze,implement,converge,constitution}/SKILL.md`）与 3 份模板（`.specify/templates/{spec,plan,checklist}-template.md`）至 `main`（`I-002`）
- [X] T034 [P] [US5] 基于 `main` 最小化修改 `.dsh/skills/speckit-tasks/SKILL.md`、`.specify/templates/tasks-template.md`（仅删除 `Tests are OPTIONAL` 冲突表述）与 `.dsh/skills/speckit-worktree-finish/SKILL.md`（第 46 行改为引用宪章原则 IV 与原则 II 交付门禁）（`I-002`）
- [X] T035 [P] [US5] 同步修正 `docs/i18n.md`、`docs/known-risks.md`、`docs/development.md`（`## 命令` 补齐 `full-check`/`build:types` 并同步 `## 文件地图`）与 `.dsh/skills/real-device-test/references/{cases,pitfalls}.md`（`I-005`）

**Checkpoint**: 全部测试治理规则唯一归属于 `.specify/constitution.md`，无跨文档复述与失效引用。

---

## Phase 9: 产物导出校验修复与纯逻辑单测补强（I-006）

**Goal**: 修复 `package.json` `exports` 中 10 条失效 `types` 路径并纳入 `dist-freshness` / `package-pack` 校验，补齐被误删的纯服务与前端异步状态机单元测试，清理零引用测试辅助代码。

**Independent Test**: `pnpm format && pnpm run full-check` 退出码 `0`，且 `package.json` 全部 `exports` 指向的 `import`/`types` 与 `cordis.patch.yml` 行目录均由自动化校验覆盖。

- [X] T036 [US1] 修复 `package.json` `exports` 中 10 条子路径 `types` 字段（`./dist/<name>.d.ts` → `./dist/<name>/index.d.ts`），并在 `tests/support/dist-freshness.ts`、`tests/dist-freshness.test.ts` 与 `tests/package-pack.test.ts` 纳入 `package.json` `exports` 与 `cordis.patch.yml` 行资产一致性校验（`I-006`）
- [X] T037 [P] [US2] 补齐 `src/official-features/index.ts` 中 `createFeatureService` 的纯 DI 单元测试（覆盖参数校验、`unavailable`、`restoreConditionalRow`、多行切换、错误传播与 `busy()`），并在 `tests/official-features-patch.test.ts` 中隔离不存在文件的临时路径（`I-006`）
- [X] T038 [P] [US2] 在 `tests/client-sidebar-file-tools.test.ts` 补齐 `SidebarDraftStore` 的 `verifyDiskNow`、`saveDraft`（含 409 冲突收敛与 `force`）、`saveDiff` 与 `scheduleDiskCheck` 异步状态机边界测试（`I-006`）
- [X] T039 [P] [US1] 清理 `tests/helpers.ts` 零引用死代码与 `tests/support/primitives.ts` 零引用内部类型重导出，同步更新 `docs/development.md` 测试文件表（`I-006`）

**Checkpoint**: 全部 `package.json` `exports` 有效，`test:code` 与 `test:dist` 全量通过。

---

## Phase 10: 隔离实机脚本加固、端到端补全与实跑验收（I-003, I-004）

**Goal**: 修复 `real-device-test` Windows 进程回收与多处隔离逃逸缺陷，修正 C10 假绿与 C4 时机，补齐 `FR-008` 要求的前后端通信与核心前端交互实机覆盖，并在本地完全隔离的同版本 DSH 环境中实际跑通。

**Independent Test**: 按 `quickstart.md` 第 3 节运行隔离实机全流程，`run-test.mjs`、`browser-test.mjs` 与 `gui-down.sh` 均以退出码 `0` 结束，无孤儿 GUI 进程残留，本机 `~/.dsh` 与仓库 worktree 零污染。

- [X] T040 [US4] 加固 `.dsh/skills/real-device-test/scripts/{setup-env.sh,register-workspace.mjs,gui-up.sh,gui-down.sh,mock-provider.mjs,run-test.mjs}` 与 `SKILL.md`：消除仓库默认回退与全局 `dsh` 回退、强制 `DSH_HOME`/`RDT_WORKSPACE`/git-common-dir 隔离校验、在 Windows 捕获真实 WINPID 并使用 `MSYS_NO_PATHCONV=1 taskkill /F /T /PID`、修复超时孤儿清理与 CRLF/ANSI 剥离及带引号 `eval`（`I-003`）
- [X] T041 [US4] 修复并扩展 `.dsh/skills/real-device-test/scripts/browser-test.mjs`：修复 C10 `[role="menu"]` 匹配、Escape 关闭与二次确认交互；将 C4 控制台零报错移至末尾；A3 严格断言全部行激活；补齐 `perf-optimization`、`POST /official-features`、`POST /compaction-config` 与 `sidebar-file-tools` UI（编辑/选区/目录浏览/`/ops/resolve`）断言；修复 E1/E2 跨平台判断与 `sendMockPrompt` 轮次竞态（`I-004`）
- [X] T042 [US4] 运行 `pnpm format && pnpm run full-check` 及隔离 DSH 实机全流程验证（`setup-env.sh` → `run-test.mjs` → `gui-up.sh` → `browser-test.mjs` → `gui-down.sh`），核实零残留进程与零仓库/本机污染，同步更新 `CHANGELOG.md` 与 `issues.md` 状态（`I-003`, `I-004`）

---

## Dependencies & Execution Order

- **Phase 1（治理与宪章）** 无代码依赖，优先确立 v3.0.0 规范作为后续全仓重构准绳。
- **Phase 2（清理与单一事实源）** 依赖 Phase 1 完成（新宪章生效），并阻塞 Phase 3–5（因 `helpers.ts`、`vitest.config.ts`、`dist-freshness.ts` 属于共享基础）。
- **Phase 3、Phase 4、Phase 5** 均依赖 Phase 2 完成，彼此之间按不同文件集划分，可顺序或并行推进，每阶段独立验收并提交 commit。
- **Phase 6（隔离实机测试）** 依赖前 5 阶段代码稳定，运行 `pnpm build` 后在隔离 DSH 中实跑端到端验证。
- **Phase 7（最终验收与文档）** 依赖 Phase 1–6 全部完成。
