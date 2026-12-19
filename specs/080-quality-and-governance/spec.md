# Feature Specification: 插件测试重构与 Spec 宪章治理

**Feature Branch**: `test/080-quality-and-governance`

**Created**: 2026-12-19

**Status**: Approved

**Input**: User description: "本项目测试代码质量太低了。优化它 并调整 spec流程或者宪章"

## Open Decisions

<!--
Status values:
- Draft: the current full document is not approved or waived.
- Approved: the user approved the current full document.
- Waived: the user waived the review and accepted the recorded risks.
Record each undecided question with a stable id and its dependencies.
-->

- 无未决项。

## Clarifications

### Session 2026-12-19

- 用户明确五项核心测试原则：
  1. 只测试插件行为。
  2. 单元测试聚焦函数对各类输入的输出情况以及对边界情况的处理。
  3. 前端以及前后端通信部分由 DSH 加载插件并实际测试行为。
  4. 测试不对环境做任何假设。
  5. 删除毫无意义、拖慢时间的测试与文本测试；README 和 shell 脚本完全不进入测试。
- [D-001] Q: 打包与依赖声明类检查（`package-pack`、`client-bundle`、`dependency-versions`、`metadata`、`release-archive`）的保留与删除边界如何界定？ -> A: 选择 A（最小发布防线）：保留精简后的 `package-pack`（仅验 `npm pack` 进包清单，移除 `dist/client.js` 源码字符串匹配）与 `dependency-versions`（改用 `yaml` 解析，守护宪章原则 I 依赖锁定）；删除 `metadata.test.ts`（移除 README/文案/标点/标题检查）、`release-archive.test.mjs` 与 `client-bundle.test.ts`（前端产物加载契约由 DSH 实机加载验证）。
- [D-002] Q: 后端模块中“模拟 `ctx.connection` HTTP 路由”与“函数输入输出单元测试”的切分边界如何界定？ -> A: 选择 A：单元测试只测插件函数的输入输出与边界处理，删除重复手写的假 `connection.fetch` 路由桩与重型假 `ctx` 胶水；全部 HTTP 路由与前后端通信行为由 DSH 实机加载插件测试。
- [D-003] Q: 本次变更中对 DSH 实机测试（`.dsh/skills/real-device-test/`）的交付范围如何确定？ -> A: 选择 A：同步重构与补齐 `.dsh/skills/real-device-test/` 实机脚本，覆盖各功能行前端交互与前后端通信，并在本次重构完成后由真实 DSH 加载插件实际运行通过。
- 用户追加四项实机测试硬性隔离要求：
  1. 采用与插件依赖版本相同的 `@deepseek-ai/dsh` 包。
  2. 不得影响用户电脑内已安装的 DSH 及其数据目录与配置。
  3. 每次测试建立专门的隔离 profile 与专门的隔离 workspace。
  4. 禁止把本项目仓库（含 worktree）作为测试工作区。

## Review Record

- 2026-12-19 | Decision: Approved | Scope: current full document | Open items: none | Risks: 重构函数边界测试与扩大实机用例期间可能暴露现有插件缺陷，按 speckit-intake 跟踪；首次在隔离目录安装同版本 @deepseek-ai/dsh 需拉取 npm 包

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 清理无意义、慢速、文本、脚本与伪造行为测试 (Priority: P1)

维护者运行单元测试时，测试只覆盖本插件的行为逻辑。所有 README 检查、shell 脚本测试、静态文本/文案/CSS/提示词/默认值复述测试、假 DOM 与静态 HTML 字符串测试、假 HTTP 路由胶水、虚假通过用例及测 mock 自身逻辑的用例全部移除，套件运行迅速且信号纯净。

**Why this priority**: 现有大量文本检查、shell 脚本子进程测试、手写假 DOM 与假路由胶水拖慢执行并制造假绿，是测试质量低下的直接根源。

**Independent Test**: 运行 `pnpm test:code`，确认已删除全部 README、shell 脚本、CSS 字符串、文案/提示词原文、假 DOM、`renderToStaticMarkup`、假路由胶水与自指用例，且测试耗时显著下降。

**Acceptance Scenarios**:

1. **Given** 非插件脚本与静态文本测试（`gui-up.test.ts`、`sync-main.test.ts`、`worktree-extension.test.ts`、`release-archive.test.mjs`、`metadata.test.ts`、`client-bundle.test.ts`），**When** 完成清理，**Then** 这些文件全部移出测试套件。
2. **Given** 仅保留的最小发布防线（`package-pack.test.ts` 与 `dependency-versions.test.ts`），**When** 完成重构，**Then** `package-pack.test.ts` 仅校验发布包进出包清单并由单一事实源动态派生全量产物（含全部宿主入口与前端分包，移除 `dist/client.js` 源码字符串断言），`dependency-versions.test.ts` 使用标准 YAML 解析替代手写正则。
3. **Given** 现有前后端测试中的 CSS 常量像素匹配、README/locale 文案检查、提示词与默认值全文复述、历史删除功能名否定断言、`renderToStaticMarkup` 静态 HTML 断言、手搓假 DOM/假 `EditorView`、假 `connection.fetch` 路由桩、虚假通过（如 `client-status.test.ts`）与测 mock 自身逻辑用例（如 `change-workdir.test.ts`、`client-restart.test.ts`），**When** 完成清理，**Then** 这些低质量测试全部移除。

---

### User Story 2 - 强化插件函数的输入输出与边界单元测试 (Priority: P1)

维护者修改插件后端或前端任意逻辑函数时，单元测试以清晰、多样的输入样本全面覆盖正常输出与边界处理（空值、非法参数、越界值、冲突、重复调用、异常与错误路径）。

**Why this priority**: 函数级输入输出与边界测试速度快、确定性强、不依赖宿主与浏览器环境，是插件逻辑正确性的第一道防线。

**Independent Test**: 运行 `pnpm test:code`，确认每个保留和重构的测试文件均直接测试插件函数的输入输出与边界处理，对核心函数注入边界缺陷时对应测试立即失败。

**Acceptance Scenarios**:

1. **Given** 后端插件核心函数（路径解析与工作区边界校验、工具 Schema 裁剪、推理块清理与失败分类、行状态判定、压缩参数校验、官方功能状态推导、补丁 YAML 读写、文件 I/O 与冲突处理、剪贴板 URI 解析、技能 frontmatter 解析与过滤、Git Bash 探测与版本校验逻辑、工具变更合批协调等），**When** 提供典型输入、空输入、畸形输入、极值与冲突输入，**Then** 单元测试精确验证函数返回值、状态变化与错误结果。
2. **Given** 前端模块中的纯逻辑函数（选区码点与行列计算、注释切换状态变换、草稿存储状态机、行级 Diff、Markdown 源码反查与引用格式解析、清理保护链与过滤算法、重启状态机 reducer、官方功能与 Agent 优化草稿 diff、语言分包映射与按需加载器并发去重等），**When** 提供各类输入与边界条件，**Then** 单元测试在纯 Node 环境下精确验证函数行为，零假 DOM 与零 React 静态渲染。
3. **Given** 测试辅助基础设施（`tests/helpers.ts`、`tests/support/`、`vitest.config.ts`），**When** 清理零引用死代码、废弃的前端组件桩与冗余假宿主模拟后，**Then** 辅助设施精简克制，只保留纯函数测试与发布清单校验所需的公共工具。

---

### User Story 3 - 消除全部环境假设，保证单元测试零外部依赖与跨平台确定性 (Priority: P1)

单元测试在任意操作系统、无外部工具、无特定权限与无外网环境下都稳定一致，绝不对宿主机软件、系统路径、软链接权限或真实时钟速度做任何假设。

**Why this priority**: 任何对本机安装软件、平台路径或真实 `setTimeout` 延时的依赖都会导致偶发失败或静默跳过核心断言。

**Independent Test**: 在任意环境下多次重复运行 `pnpm test:code`，验证零本机软件探测、零条件静默跳过断言、零真实短延时竞态与零跨用例全局状态污染。

**Acceptance Scenarios**:

1. **Given** `bash-instead-of-pwsh-probe.test.ts` 等探测函数测试，**When** 运行测试，**Then** 仅通过显式输入与依赖注入覆盖全部探测分支与版本判定，不调用宿主机真实环境探针。
2. **Given** 涉及平台路径规则或文件操作的测试，**When** 在任意操作系统运行，**Then** 修复未转义路径字符串错误，路径解析规则以显式跨平台样本验证，临时目录用例在隔离临时路径自包含执行并在 `afterEach` 彻底清理，无条件静默跳过。
3. **Given** 涉及队列串行、防抖或异步并发的函数测试，**When** 运行测试，**Then** 使用显式异步栅栏或假时钟控制执行顺序，移除真实 `setTimeout` 时序等待，且每条用例后彻底还原全部全局状态与 stub。

---

### User Story 4 - 隔离化 DSH 实机加载插件测试前端与前后端通信 (Priority: P1)

全部前端 UI 展示、用户交互、DOM 行为与前后端 HTTP 路由、状态轮询、配置读写、宿主装载热切换，均在完全隔离的真实 DSH 环境中加载当前插件实际运行验证，既测真行为又零污染本机 DSH 与项目仓库。

**Why this priority**: 前端组件、样式与前后端通信强依赖真实 DSH 运行时；同时必须严格隔离本机 DSH 与项目工作区，防止实机测试破坏用户环境或仓库文件。

**Independent Test**: 运行重构后的 `.dsh/skills/real-device-test/` 实机测试流程，验证其独立安装与插件锁定版本一致的 `@deepseek-ai/dsh`，创建隔离 `DSH_HOME`、独立 profile 与独立临时测试 workspace（严禁指向项目目录），并在真实浏览器中跑通全部功能行的前端交互与前后端通信断言。

**Acceptance Scenarios**:

1. **Given** 实机测试环境搭建脚本（`.dsh/skills/real-device-test/scripts/setup-env.sh`），**When** 初始化实机测试环境，**Then**：
   - 从仓库 `package.json` 锁定的 `@deepseek-ai/dsh-*` 依赖版本解析目标版本号，并独立使用同版本 `@deepseek-ai/dsh` 包。
   - 使用完全独立的 `DSH_HOME`（不读写用户默认 `~/.dsh` 与全局配置），不修改或影响用户电脑内已安装的 DSH。
   - 在隔离目录中新建专用测试 profile 与专用测试 workspace（含预置测试文件与目录），严禁将本项目仓库或 worktree 注册为测试工作区。
2. **Given** 隔离 DSH 实例已加载当前构建产物，**When** 运行实机装载与浏览器端到端脚本（`run-test.mjs`、`browser-test.mjs`），**Then** 实际验证：
   - 宿主装载与全部功能行状态路由。
   - 全部前后端 HTTP 通信路由（清理会话、重启 info、手机样式表、官方功能、压缩参数配置、Agent 优化探针、文件读写与 `/ops/*` 文件操作路由）。
   - 核心前端展示与交互（侧栏扫帚二次确认、重启按钮确认流程、官方插件配置与压缩参数面板、Agent 优化配置面板、手机端视口样式、侧栏文件能力增强：编辑/选区信息/保存/新建重命名删除/悬停 `@` 提及/文本引用/目录浏览/性能优化终端标签页保持等）与控制台零报错。

---

### User Story 5 - 修订项目宪章与最小冲突技能，形成单一归属测试治理闭环 (Priority: P1)

测试原则、验证分层、反模式禁令与 Spec 各阶段门禁统一写入 `.specify/constitution.md`；通用 `speckit-*` 技能与模板在运行时直接读取宪章，仅移除与宪章正面冲突的 `Tests are OPTIONAL` 与过时质量门禁命令，同步更新 `AGENTS.md`、`docs/` 与实机测试参考文档。

**Why this priority**: 现行宪章原则 II 仍强制使用 `tests/helpers.ts` 模拟 `ctx`，`speckit-tasks` 与 `tasks-template.md` 保留 `Tests are OPTIONAL`，`speckit-worktree-finish` 硬编码过时命令。将全部规则收口到宪章并仅修正面冲突，既守住测试质量又遵守原则 III 单一归属。

**Independent Test**: 逐文件核查 `.specify/constitution.md`、`speckit-tasks/SKILL.md`、`tasks-template.md`、`speckit-worktree-finish/SKILL.md`、`AGENTS.md` 与 `docs/`，确认口径一致、零冲突且无跨文档复述。

**Acceptance Scenarios**:

1. **Given** `.specify/constitution.md`，**When** 修订原则 II（重定义为「测试原则（不可协商）」，按 MAJOR 规则将版本递增至 `3.0.0`）、原则 IV 与 Governance（增加 Spec 阶段测试门禁对照表），**Then** 明确规定：
   - 只测试插件行为；禁止对 `README.md`、shell 脚本、文案/标点、CSS 源码字面值、提示词/默认值原文复述与历史删除功能名编写测试。
   - 单元测试聚焦函数对各类输入的输出与边界处理；禁止假 DOM、`renderToStaticMarkup` 冒充交互、假 HTTP 路由胶水与测 mock 自身。
   - 单元测试零环境假设。
   - 前端交互与前后端通信 MUST 由真实 DSH 加载插件执行隔离实机测试（对齐插件锁定版本、独立 `DSH_HOME`/profile/workspace、严禁使用项目目录作为工作区）。
   - 发布内容由 `package-pack` 回归；交付与合并门禁统一为 `pnpm format && pnpm run full-check`。
   - Governance 列出 `specify`/`clarify`/`plan`/`tasks`/`analyze`/`implement`/`converge`/`worktree-finish` 各阶段对应的宪章检查门禁。
2. **Given** `.dsh/skills/speckit-*` 与 `.specify/templates/*`，**When** 按单一归属原则清理，**Then**：
   - 7 个通用技能（`specify`、`clarify`、`plan`、`analyze`、`implement`、`converge`、`constitution`）与 3 份模板（`spec-template`、`plan-template`、`checklist-template`）保持通用形态，运行时直接读取 `.specify/constitution.md`。
   - `speckit-tasks/SKILL.md` 与 `.specify/templates/tasks-template.md` 仅删除 `Tests are OPTIONAL` 冲突表述，不复述宪章细则。
   - `speckit-worktree-finish/SKILL.md` 交付门禁改为引用 `.specify/constitution.md` 原则 IV 与原则 II。
3. **Given** `AGENTS.md`、`docs/development.md`、`docs/i18n.md`、`docs/known-risks.md` 与 `.dsh/skills/real-device-test/references/`，**When** 同步更新，**Then** 遵守单一归属原则，清除所有指向已删测试文件、旧命令与旧实机流程的失效引用。

---

### Edge Cases

- 因 `src/client/*.tsx` 顶层导入宿主 `@deepseek-ai/dsh-client-ui-primitives` CSS Modules，保留 `tests/support/primitives.ts` 作为最小无渲染模块隔离桩及其 `vitest.config.ts` alias，仅移除不再使用的内部类型导出与假渲染逻辑。
- 实机测试若在本机隔离缓存目录独立安装 `@deepseek-ai/dsh@<锁定版本>`，须避免污染用户全局 `npm`/`pnpm` 全局目录与用户默认 `~/.dsh`，且实机运行后清理或妥善隔离临时测试工作区与 GUI 进程，不残留占用端口的孤儿进程。
- 若函数边界测试或 DSH 实机测试暴露出插件现有真实缺陷，按 `speckit-intake` 流程记录到 `issues.md` 并决定处理方式。
- `tests/support/dist-freshness.ts` 必须覆盖 `package.json` `exports` 与 `tsdown.config.ts` 声明的全部宿主入口、类型声明与前端分包，防止 `package-pack.test.ts` 在 `dist` 过期时误通过。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 测试套件 MUST 只测试插件行为；删除 `tests/gui-up.test.ts`、`tests/sync-main.test.ts`、`tests/worktree-extension.test.ts`、`tests/release-archive.test.mjs`、`tests/metadata.test.ts` 与 `tests/client-bundle.test.ts`。
- **FR-002**: 最小发布防线 MUST 仅保留精简后的 `tests/package-pack.test.ts`（仅校验 `npm pack` 进出包清单并基于 `package.json`/`tsdown.config.ts` 覆盖全量产物，移除 `dist/client.js` 源码字符串断言）与 `tests/dependency-versions.test.ts`（改用 `yaml` 解析 `pnpm-workspace.yaml`），同步修复 `tests/support/dist-freshness.ts` 消除产物漏检与清单双写。
- **FR-003**: 现有前后端测试 MUST 彻底清除所有低价值与伪造测试，包括 README 检查、locale/提示词/默认值原文复述、标点风格正则、CSS 常量像素匹配、历史已删功能名否定断言、`renderToStaticMarkup` 静态 HTML 断言、手写假 DOM、复制的假 `EditorView`、重复手写的假 `connection.fetch` 路由桩与重型假 `ctx` 胶水、虚假通过缺陷及测 mock 自身逻辑用例。
- **FR-004**: 单元测试（`test:code`）MUST 聚焦后端与前端纯逻辑函数对各类输入的输出情况与边界处理（典型值、空值、非法输入、极值、冲突、重复调用与错误分支）。
- **FR-005**: 单元测试 MUST 不对环境做任何假设：移除宿主机真实软件探测、消除跨平台未转义路径错误与条件静默跳过、使用确定性异步栅栏或假时钟替代真实 `setTimeout` 短延时、隔离临时目录并彻底还原每条用例的全局状态。
- **FR-006**: 精简重构测试辅助设施（`tests/helpers.ts`、`tests/support/`、`vitest.config.ts`），删除零引用死代码、废弃的前端组件桩与不再使用的别名配置。
- **FR-007**: 重构与补齐 `.dsh/skills/real-device-test/` 实机测试体系，硬性满足四项隔离要求：
  1. 从仓库 `package.json` 锁定的 `@deepseek-ai/dsh-*` 依赖版本读取目标版本号，独立使用同版本 `@deepseek-ai/dsh` 包。
  2. 全程使用独立隔离的 `DSH_HOME`，不修改、不读写用户电脑内已安装的 DSH 及其配置与 profile。
  3. 每次建立专门的测试 profile 与专门的测试 workspace（预置测试文件样本）。
  4. 严禁把本项目仓库（含 worktree）作为测试工作区。
- **FR-008**: 实机测试脚本（`run-test.mjs`、`browser-test.mjs`）MUST 覆盖本插件全部功能行的装载、前后端 HTTP 通信与核心前端展示及交互行为，并在本次变更完成后在隔离的真实 DSH 环境中执行通过。
- **FR-009**: 按宪章修订流程更新 `.specify/constitution.md`（原则 II 升级为「测试原则（不可协商）」，版本 `2.5.0 → 3.0.0`；原则 IV 统一交付门禁为 `pnpm format && pnpm run full-check`；Governance 补充 Spec 阶段测试门禁对照表）。
- **FR-010**: 保持通用 `speckit-*` 技能与模板由运行时读取宪章（不复述原则细则），仅删除 `speckit-tasks/SKILL.md` 与 `.specify/templates/tasks-template.md` 中的 `Tests are OPTIONAL` 冲突条款，将 `speckit-worktree-finish/SKILL.md` 门禁改为引用宪章，并同步更新 `AGENTS.md`、`docs/development.md`、`docs/i18n.md`、`docs/known-risks.md` 与 `.dsh/skills/real-device-test/references/`。

### Key Entities

- **函数行为单元测试（`test:code`）**: 覆盖插件后端与前端纯逻辑函数的确定性测试，聚焦多样输入输出与边界处理，零环境假设、零假 DOM、零假路由、零文本复述。
- **最小发布防线（`test:dist` + `dependency-versions`）**: 校验 `npm pack` 进包边界、全量产物新鲜度与 `@deepseek-ai/dsh-*` 依赖版本锁定。
- **隔离 DSH 实机端到端测试（`real-device-test`）**: 使用同版本独立 `@deepseek-ai/dsh`、独立 `DSH_HOME`/profile/workspace（禁用项目目录）加载当前插件并驱动真实浏览器，验证全部前端交互与前后端通信。
- **宪章与 Spec 测试治理体系**: `.specify/constitution.md`（v3.0.0）、4 份 `.specify/templates/*`、相关 `.dsh/skills/speckit-*`、`AGENTS.md` 与 `docs/development.md`。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 测试套件中 README 检查、shell 脚本测试、文案/提示词/CSS 字符串复述、假 DOM、`renderToStaticMarkup`、假 HTTP 路由胶水、虚假通过与测 mock 自身的用例数量均为 0。
- **SC-002**: 保留与重构的全部单元测试均聚焦插件函数的输入输出与边界处理，零宿主机软件探测、零条件静默跳过、零真实 `setTimeout` 时序依赖，`pnpm test:code` 连续稳定通过。
- **SC-003**: `tests/support/dist-freshness.ts` 与 `tests/package-pack.test.ts` 覆盖全部声明的 `package.json` `exports`、宿主入口、类型声明与前端分包，缺漏率为 0%。
- **SC-004**: 重构后的 `.dsh/skills/real-device-test/` 在完全隔离的同版本 DSH 环境、独立 profile 与独立非仓库 workspace 中加载当前插件并运行通过，覆盖全部功能行装载、前后端通信与核心前端交互，且本机用户 DSH 环境与项目工作区零污染。
- **SC-005**: 宪章（v3.0.0）完整承载测试原则、质量门禁与 Spec 阶段门禁；通用 `speckit-*` 技能与模板零冲突、零复述且无 `Tests are OPTIONAL`；`AGENTS.md` 与 `docs/` 口径一致且遵守单一归属原则。
- **SC-006**: `pnpm format && pnpm run full-check` 在 worktree 中全量通过。

## Assumptions

- 本次重构聚焦测试代码优化、测试基础设施精简、实机测试隔离重构以及宪章/Spec 流程调整，默认不改变插件对外功能行为。
- 单元测试保持纯 Node 运行环境，不引入任何浏览器或 DOM 模拟库。
- `.dsh/skills/speckit-*` 与 `.dsh/skills/real-device-test/` 均由本仓库直接维护。
