# Feature Specification: 迁移插件模板测试体系、隔离实机脚本、轮询脚本与宪章 v3.0.0

**Feature Branch**: `refactor/084-tests-scripts-constitution`

**Created**: 2026-12-20

**Status**: Waived

**Input**: User description: "将插件模板 D:\Git\self\dsh-plugin-template 的优化（commit 3658e9f：模板测试优化、隔离实机测试脚本、轮询脚本与宪章 v3.0.0）迁移到本项目，并照此优化项目自身的测试、宪章与脚本等。过往的 spec 不用管；本次任务暂时沿用旧 spec 流程。自行推进到合并 PR（实现、验证、提 PR 并合并）。"

## Open Decisions

无未决项。全部范围与实现选择已由插件模板 commit `3658e9f` 与当前仓库实证确认，且用户派发指令明确要求沿用旧 spec 流程自主推进至合并 PR。

## Clarifications

### Session 2026-12-20

- [Exploration] `package.json` 的 `exports` 中 `./sweeper`、`./reasoning-reset`、`./claude-skills`、`./restart`、`./mobile`、`./official-features`、`./codex-behavior`、`./lite-send-message`、`./sidebar-file-tools`、`./perf-optimization` 共 10 个子路径的 `types` 字段当前指向 `./dist/<name>.d.ts`，而 `tsc -p tsconfig.build.json` 实际生成 `./dist/<name>/index.d.ts`。按单一事实源派生全量构建产物并同步修正 `exports` `types` 字段。
- [Exploration] 本项目已有测试共 51 个 `code` 文件与 2 个 `dist` 文件。其中 `tests/gui-up.test.ts`、`tests/sync-main.test.ts`、`tests/worktree-extension.test.ts`、`tests/release-archive.test.mjs`、`tests/metadata.test.ts`、`tests/client-bundle.test.ts`、`tests/client-mobile.test.ts` 属于非插件脚本、静态元数据、产物虚拟机执行或纯假 DOM 测试，全部移出测试套件；`tests/client-*.test.ts` 中含 `makeClientCtx`、`renderToStaticMarkup`、CSS 源码字面值、假 `document`/`MutationObserver` 桩与静态字典断言的部分一并清理，保留并强化纯函数输入输出与边界测试；`tests/bash-instead-of-pwsh-probe.test.ts` 的宿主机探测、`tests/sidebar-file-ops-host.test.ts` 的按权限静默跳过与各测试中的真实 `setTimeout` 延时替换为确定性异步栅栏或假时钟。
- [Exploration] 本项目 `.dsh/skills/real-device-test/scripts/browser-test.mjs` 的 C5–C8 用例在文件树定位 `README.md` 与 `src` 目录。隔离 `setup-env.sh` 在独立 `test-workspace` 中预置 `README.md`、`src/sample.ts` 与 `notes/hello.txt`，使全部端到端用例在独立工作区运行且零触碰本仓库。
- [Exploration] 本项目 `.specify/constitution.md` 当前为 `2.5.0`，原则 I 包含 `cordis` 子包与 `pnpm peers check` 要求，原则 III 包含 `locale/`、`rows/` 同步要求，原则 VI 定义前端 UI 风格。升级至 `3.0.0` 时保留上述项目特有约束，同时完整合入模板 commit `3658e9f` 的原则 II「测试原则」、原则 IV「质量门禁」、原则 VII「脚本输出克制」与 Governance「Spec 阶段门禁」表。

## Review Record

- 2026-12-20 | Decision: Waived | Scope: current full document | Open items: none | Risks: 清理伪 DOM 与静态 HTML 渲染测试后，前端 DOM 挂载、样式计算与交互回归依赖四重隔离实机端到端验证；用户通过自主派发指令明确授权直接推进至合并 PR。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 重构项目测试体系为纯函数边界单测与单一事实源发布防线 (Priority: P1)

插件维护者运行 `pnpm test:code` 与 `pnpm run full-check` 时，单元测试仅验证插件自身逻辑的输入输出与边界条件，最小发布防线从单一事实源派生全部构建产物、声明文件与 `exports` 目标，套件快速且确定性执行。

**Why this priority**: 当前测试套件混有工作流 shell 脚本测试、静态元数据与标点测试、`node:vm` 前端产物模拟、`renderToStaticMarkup` 静态 HTML 断言、假 DOM 桩、宿主机软件探测与真实短延时；同时 `dist-freshness.ts` 与 `package-pack.test.ts` 手写重复清单，漏检了 `package.json` `exports` 中 10 个子路径的 `.d.ts` 路径错位。

**Independent Test**: 运行 `pnpm format && pnpm run full-check`，确认违规测试与假上下文桩已清除，保留的纯逻辑单测覆盖边界条件且全部通过，`test:dist` 从单一事实源校验全量产物、`exports` 目标与进出包边界。

**Acceptance Scenarios**:

1. **Given** 非插件脚本、静态元数据、前端产物虚拟机执行与纯假 DOM 测试文件（`tests/gui-up.test.ts`、`tests/sync-main.test.ts`、`tests/worktree-extension.test.ts`、`tests/release-archive.test.mjs`、`tests/metadata.test.ts`、`tests/client-bundle.test.ts`、`tests/client-mobile.test.ts`），**When** 完成清理，**Then** 这些文件及 `tests/helpers.ts` 中的 `makeClientCtx`、`makeMessage`、`textBlock` 与 `tests/support/primitives.ts` 中的假 JSX 组件桩全部移出套件，`vitest.config.ts` 启用 `clearMocks: true` 与 `restoreMocks: true`。 `[Unit: Function I/O]`
2. **Given** 保留的插件后端与前端单测文件（含 `tests/client-*.test.ts`、`tests/codex-behavior.test.ts`、`tests/bash-instead-of-pwsh*.test.ts`、`tests/official-features-queue.test.ts`、`tests/sidebar-file-ops-host.test.ts`），**When** 清理 `renderToStaticMarkup`、假 `document`/`MutationObserver` 桩、CSS 源码字面值断言、静态字典与提示词原文断言、宿主机探测跳过与真实 `setTimeout` 延时，**Then** 全部单测仅在纯 Node 环境下针对插件纯函数与最小后端接线验证正常输出与边界处理，核心逻辑出错时测试稳定失败。 `[Unit: Function I/O]`
3. **Given** `tsdown.config.ts`、`package.json` `exports`、`tests/support/dist-freshness.ts`、`tests/dist-freshness.test.ts`、`tests/package-pack.test.ts`、`tests/pack-report.test.ts` 与 `tests/dependency-versions.test.ts`，**When** 运行 `pnpm run full-check`，**Then** `dist-freshness.ts` 与 `package-pack.test.ts` 从 `tsdown.config.ts` 导出的 `HOST_ENTRIES` / `CLIENT_BUNDLE_FILES` 与 `package.json` `exports` 动态派生全量构建产物并校验进出包边界，`exports` 的 10 个错位 `types` 字段已修正，`dependency-versions.test.ts` 统一使用 `yaml` 解析 `pnpm-workspace.yaml` 与 `pnpm-lock.yaml`。 `[Unit: Function I/O]`

---

### User Story 2 - 新增克制输出轮询脚本并修复发版脚本执行顺序 (Priority: P1)

维护者与 Agent 执行 `/speckit-worktree-finish` 等待 PR CI 与合并、执行 `/release` 跟踪 Actions 运行或执行 `pnpm run release` 时，轮询脚本输出简洁的单行阶段与结果，等待期间零重复刷屏，发版脚本先完成格式化与全量质量门禁再递增版本号。

**Why this priority**: `gh pr checks --watch` 与 `gh run watch` 在非 TTY 后台任务下周期性刷新整张表格并刷屏 `Refreshing ... Press Ctrl+C to quit.`；`package.json` 的 `release` 脚本将 `pnpm format` 置于 `pnpm check` 之后且跳过 `full-check`。

**Independent Test**: 在非 TTY 管道下以模拟 `WORKTREE_GH` 验证 `.specify/scripts/wait-pr-checks.sh`、`wait-pr-merge.sh` 与 `wait-ci-run.sh` 的启动输出、状态变化输出、未变化周期零输出、瞬时错误重试与终态退出码；核对 `package.json` 的 `release` 脚本顺序。

**Acceptance Scenarios**:

1. **Given** 包含等待中 CI 检查或尚未注册检查的 PR，**When** 在非 TTY 环境运行 `.specify/scripts/wait-pr-checks.sh "<PR>"`，**Then** 启动输出 1 行等待提示，初始空窗输出 1 次等待检查注册，检查状态集合变化时输出 1 行摘要，状态未变周期输出 0 行，全部通过退出 0，任一失败或取消立即快速失败输出名称与链接并退出非 0。
2. **Given** 等待合并或评审反馈的 PR，**When** 运行 `.specify/scripts/wait-pr-merge.sh "<PR>"`，**Then** stderr 在启动与状态变化时输出 1 行进展，未变化周期静默，到达 `MERGED`、`CLOSED <mergedAt>`、`CONFLICTING` 或 `FEEDBACK` 时 stdout 输出终态令牌并退出 0。
3. **Given** 运行中的 GitHub Actions workflow run，**When** 运行 `.specify/scripts/wait-ci-run.sh "<run-id>"`，**Then** 启动、状态变化与终态各输出 1 行简洁信息，成功/跳过/中立退出 0，失败退出非 0。
4. **Given** `package.json` 的 `release` 脚本，**When** 检查脚本定义，**Then** 先执行 `pnpm format && pnpm run full-check`，再依次执行 `npm version patch`、`node scripts/release-archive.mjs`、`git push` 与 `git push --tags`。

---

### User Story 3 - 升级实机测试脚本为四重隔离并适配组合包全量端到端验证 (Priority: P1)

维护者在真实 DSH 宿主上运行 `.dsh/skills/real-device-test/` 端到端验证本插件九大功能行、路由与浏览器交互时，宿主包、数据目录、profile 与样本工作区全程与本机 `~/.dsh` 及项目仓库隔离，支持跨平台端口探测、精确 PID 追踪与一键停止测试 GUI 进程。

**Why this priority**: 现有实机脚本默认读写用户 `~/.dsh`、回退复用全局 `dsh`、将本项目仓库本身注册为测试工作区、依赖 Windows 专属 `netstat` 且缺少 `gui-down.sh`。

**Independent Test**: 按 `.dsh/skills/real-device-test/SKILL.md` 执行 `setup-env.sh --export`、`run-test.mjs`、`gui-up.sh`、`browser-test.mjs` 与 `gui-down.sh`，确认四项隔离不变量强制生效、组合包后端与浏览器全量用例通过、控制台零报错且 GUI 进程干净停止。

**Acceptance Scenarios**:

1. **Given** 运行 `.dsh/skills/real-device-test/scripts/setup-env.sh`，**When** 搭建实机环境，**Then** 脚本解析 `package.json` 唯一锁定的 `@deepseek-ai/dsh-*` 版本并在隔离缓存目录安装同版本 `@deepseek-ai/dsh`，创建独立临时 `DSH_HOME`、独立 profile 与预置 `README.md`、`src/sample.ts`、`notes/hello.txt` 的独立 `test-workspace`，硬校验拒绝任何与 `~/.dsh`、当前仓库或主仓库重叠的路径，将冗长安装日志写入文件，支持 `--export` 导出环境变量。 `[Real-Device: DSH]`
2. **Given** 隔离环境就绪，**When** 运行 `run-test.mjs`，**Then** 强制读取隔离 `DSH_HOME`、`RDT_WORKSPACE` 与 `RDT_DSH_PKG`，校验四重隔离不变量、宿主版本对齐、根行与全部功能行在 loader 中激活、已安装产物与仓库一致以及已删除旧行不存在。 `[Real-Device: DSH]`
3. **Given** 隔离环境就绪，**When** 运行 `gui-up.sh`、`browser-test.mjs` 与 `gui-down.sh`，**Then** `gui-up.sh` 通过 Node 直接启动隔离宿主入口并写入真实 OS PID 到 `gui.pid`、跨平台探测端口、剥离 ANSI 转义序列导出 URL/token 并在失败时自动回收；`browser-test.mjs` 校验隔离约束并跑通状态路由、探针、后端路由、前端按钮、悬停 `@`、右键菜单、搜索预览、Agent优化配置与控制台零报错；`gui-down.sh` 按 `gui.pid` 精确停止进程树并删除 `gui.pid`。 `[Real-Device: DSH]`

---

### User Story 4 - 升级项目宪章至 v3.0.0 并同步模板、技能与文档 (Priority: P2)

项目维护者与 Agent 执行 Spec Kit 流程时，项目宪章、模板、技能与文档构成单一归属的测试与脚本治理体系，口径完全对齐。

**Why this priority**: 现行宪章 v2.5.0 原则 II 仍强制模拟 `ctx`、原则 IV 交付门禁仍为 `pnpm check`、缺少原则 VII「脚本输出克制」与 Governance 阶段门禁表；模板、技能与 `docs/` 仍保留冲突表述和失效测试文件引用。

**Independent Test**: 逐文件核查 `.specify/constitution.md`、`.specify/templates/tasks-template.md`、`.dsh/skills/` 与 `docs/`，确认无冲突、无失效引用、无跨文档复述且符合 `AGENTS.md` 写作规范。

**Acceptance Scenarios**:

1. **Given** `.specify/constitution.md`，**When** 升级至 v3.0.0，**Then** 保留本项目原则 I、III、VI 的包级约束，重定义原则 II 为「测试原则」，升级原则 IV 交付门禁为 `pnpm format && pnpm run full-check`，新增原则 VII「脚本输出克制」，在 Governance 补充「Spec 阶段门禁」对照表。
2. **Given** `.specify/templates/tasks-template.md`、`.dsh/skills/speckit-tasks/SKILL.md`、`.dsh/skills/speckit-worktree-finish/SKILL.md` 与 `.dsh/skills/release/SKILL.md`，**When** 完成同步，**Then** 清除 `Tests are OPTIONAL` 与按需写测试冲突表述，交付门禁引用宪章原则 IV 与原则 II，等待步骤改调 `.specify/scripts/` 轮询脚本。
3. **Given** `docs/development.md`、`docs/i18n.md`、`docs/known-risks.md` 与 `.dsh/skills/real-device-test/` 文档，**When** 完成同步，**Then** 更新命令清单、测试分层与文件清单、worktree 与轮询脚本清单、隔离实机流程与文件地图，清除所有已删文件与旧 `~/.dsh-local` 引用。

---

### Edge Cases

- 在嵌套 git worktree（`worktrees/<NNN>-<name>`）中运行 `setup-env.sh` 或 `register-workspace.mjs` 时，路径重叠校验必须同时覆盖当前 worktree 路径与主仓库根目录。
- `gui-up.sh` 启动失败或超时时必须调用 `gui-down.sh` 回收后台子进程，避免残留占口进程阻塞运行目录清理。
- 轮询脚本遇到瞬时 `gh` 网络或解析失败时容错重试并在成功查询后重置错误计数，连续失败达到上限后报错退出 `1`。
- `package.json` `exports` 中存在目录入口与顶层入口两种源码布局（`src/<name>/index.ts` 与 `src/<name>.ts`）时，单一事实源推导必须正确映射各自生成的 `.d.ts` 路径。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 测试套件 MUST 仅覆盖插件自身行为与最小发布防线，移除 `tests/gui-up.test.ts`、`tests/sync-main.test.ts`、`tests/worktree-extension.test.ts`、`tests/release-archive.test.mjs`、`tests/metadata.test.ts`、`tests/client-bundle.test.ts` 与 `tests/client-mobile.test.ts`。
- **FR-002**: `tests/helpers.ts` MUST 移除 `makeClientCtx`、`makeMessage`、`textBlock` 与所有前端客户端桩类型，仅保留最小后端 `makeCtx`、`volatile`、`makeConfigFormScope` 与 `makeLoader`；`tests/support/primitives.ts` MUST 移除假 JSX 组件桩并仅保留纯类型重导出。
- **FR-003**: 保留的单元测试（`tests/*.test.ts`）MUST 在纯 Node 环境下验证函数输入输出与边界条件，移除全部 `renderToStaticMarkup` 静态 HTML 断言、假 `document`/`MutationObserver` 桩、CSS 源码字面值断言、静态字典与 `README.md`/提示词原文断言、宿主机探测跳过，并将真实 `setTimeout` 延时替换为显式异步栅栏或假时钟；`vitest.config.ts` MUST 开启 `clearMocks: true` 与 `restoreMocks: true`。
- **FR-004**: `tsdown.config.ts` MUST 导出 `HOST_ENTRIES` 与 `CLIENT_BUNDLE_FILES` 单一事实源；`package.json` `exports` 中 10 个子路径的 `types` 字段 MUST 修正为实际生成的 `dist/<name>/index.d.ts`；`tests/support/dist-freshness.ts`、`tests/dist-freshness.test.ts` 与 `tests/package-pack.test.ts` MUST 从单一事实源派生全量构建产物并校验 tarball 进出包边界（含排除 `specs/`、`.specify/`、`.dsh/`），移除 `dist/client.js` 源码字符串断言。
- **FR-005**: `tests/dependency-versions.test.ts` MUST 使用 `yaml` 解析 `pnpm-workspace.yaml` 与 `pnpm-lock.yaml`，校验全部 `@deepseek-ai/dsh-*` 直接依赖锁定同一确切版本、`peerDependencies` 下界为 `>=<锁定版本>` 且 `minimumReleaseAgeExclude` 无缺失与陈旧条目。
- **FR-006**: `.specify/scripts/` MUST 新增 `wait-pr-checks.sh`、`wait-pr-merge.sh` 与 `wait-ci-run.sh`，遵守非 TTY 安全输出、状态签名去重与有限次瞬时错误重试契约；`package.json` 的 `release` 脚本 MUST 先运行 `pnpm format && pnpm run full-check` 再递增版本。
- **FR-007**: `.dsh/skills/real-device-test/` MUST 强制实施四重隔离约束（独立同版本 `@deepseek-ai/dsh`、独立临时 `DSH_HOME`、独立 profile 与预置样本的 `test-workspace`、禁止仓库与 worktree 作为工作区），新增 `gui-down.sh`，升级 `setup-env.sh`、`register-workspace.mjs`、`gui-up.sh`、`mock-provider.mjs`、`run-test.mjs` 与 `browser-test.mjs`，保持本组合包全部后端与浏览器实机用例及控制台零报错断言可用。
- **FR-008**: `.specify/constitution.md` MUST 升级至 v3.0.0（原则 II「测试原则」、原则 IV「质量门禁」、原则 VII「脚本输出克制」与 Governance「Spec 阶段门禁」表），并同步更新 `.specify/templates/tasks-template.md`、`.dsh/skills/`、`docs/development.md`、`docs/i18n.md`、`docs/known-risks.md` 与 `CHANGELOG.md`。

### Key Entities

- **函数边界单元测试（`test:code`）**: 纯 Node 环境下确定性运行的插件纯函数、最小后端接线与依赖版本锁定校验。
- **最小发布防线（`test:dist`）**: 基于 `tsdown.config.ts` 与 `package.json` `exports` 单一事实源的全量产物新鲜度与 `npm pack --dry-run` 进出包回归校验。
- **克制输出轮询脚本（`.specify/scripts/wait-*.sh`）**: 无刷屏且具备启动、状态变化与终态单行输出的 PR 检查、PR 合并与 Actions run 等待脚本。
- **四重隔离实机测试套件（`real-device-test`）**: 独立宿主版本缓存、独立 `DSH_HOME`、独立 profile 与独立样本工作区的端到端验证脚本集。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 测试套件中非插件 shell 脚本测试、静态元数据/文案/README 测试、`renderToStaticMarkup` 静态 HTML 断言、`makeClientCtx`、`node:vm` 产物执行、假 DOM 桩、CSS 源码字面值断言、宿主机探测跳过与真实短延时数量为 0。
- **SC-002**: `tsdown.config.ts` 与 `package.json` `exports` 声明的全部构建产物在 `dist-freshness.ts` 与 `package-pack.test.ts` 中的覆盖率为 100%，零硬编码双写与路径错位。
- **SC-003**: 在非 TTY 环境下运行 `wait-pr-checks.sh`、`wait-pr-merge.sh` 与 `wait-ci-run.sh` 时，产生 `Refreshing ...` 刷屏行数为 0，状态未变周期输出为 0 行，启动、每次状态变化与终态各有 1 行可读输出，退出码准确反映结果。
- **SC-004**: 四重隔离实机测试在独立 `DSH_HOME`、独立同版本 `@deepseek-ai/dsh` 与非仓库 `test-workspace` 下完整通过本组合包后端与浏览器全部用例（含控制台 0 error），本机 `~/.dsh` 与项目仓库零改动，`gui-down.sh` 停止后无残留测试 GUI 进程。
- **SC-005**: 宪章 v3.0.0、Spec 模板、技能与 `docs/` 零冲突、零失效引用，且 `pnpm format && pnpm run full-check` 以退出码 0 通过。

## Assumptions

- 本次不改变 `@deepseek-ai/dsh-*` 锁定版本（保持 `0.3.0-rc.2`）。
- 单元测试保持纯 Node 环境，不引入任何 DOM 模拟依赖。
