# Feature Specification: 同步模板 Spec Kit 与前端风格约束变更

**Feature Branch**: `refactor/057-sync-template-spec`

**Created**: 2026-12-17

**Status**: Waived

**Input**: User description: "要求完全同步模板的 spec 变更，包括前端和移除 `.specify` 上游外壳两个主要部分。完全自行推进，包括合并 PR 和收尾。参考模板仓库：`D:\Git\self\dsh-plugin-template`（最新变更见 PR #31 等）。"

## Open Decisions

- 无待确认决策

## Clarifications

### Session 2026-12-17

- [D-001] Q: 模板仓库中哪些变更属于本次同步范围？ -> A: 同步模板自 fork 以来的全部 Spec Kit 流程与宪章规范变更：PR #25（`finish-worktree.sh --abandon` 关闭 open PR 并删除远程分支）、PR #26（宪章原则 III 用户文档与 README 规则对齐）、PR #28（`speckit-intake` 与流程途中报告分流）、PR #29（宪章新增原则 VI 前端 UI 风格与 `docs/development.md` 链接）、PR #30（阶段提交分离、冻结已提交阶段、英文 `speckit-intake` 与单一归属精简）、PR #31（移除 `.specify/` 上游外壳、打薄布局、skill 按分支定位与文档测试同步）。模板示例专属的 `demo_echo`、`README.md` 与 `docs/template-conversion.md` 不引入。
- [D-002] Q: 本仓库宪章版本号与既有 `2.4.0` 原则如何衔接？ -> A: 保留本仓库 `2.4.0` 既有的原则 I（`peerDependencies` 兼容范围与传递 peer 校验）与原则 II（完整发布清单含 `assets`、`locale`、`rows`、`icon.svg`）；在原则 III 并入用户文档/README 规则并保留 `locale/`、`rows/` 元数据同步要求；新增原则 VI（前端 UI 风格）；版本号由 `2.4.0` 递增至 `2.5.0`。
- [D-003] Q: 自主推进模式下的审查门禁与 PR 合并如何处理？ -> A: 用户指令明确要求完全自行推进、合并 PR 并收尾。按宪章 Governance 优先级，规格与计划审查标记 `Waived`，在 CI 全部通过后执行 PR 合并与 worktree 清理收尾。
- [D-004] Q: `speckit-*/SKILL.md` 的 metadata `author` 字段如何设置？ -> A: 保持为 `dsh-plugin-practical-tool-bundle`，`source` 为 `local`。

## Review Record

- 2026-12-17 | Decision: Waived | Scope: current full document | Open items: none | Risks: 用户明确要求完全自行推进（含合并 PR 与收尾），免除人工确认；既有未合并分支需在合并 `main` 后改用新 `.specify/` 路径

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 宪章纳入前端 UI 风格约束并对齐文档规则 (Priority: P1)

开发者与 Agent 在规划、实现和评审涉及前端 UI 的需求时，依据宪章原则 VI 保持 DSH 原生视觉与交互风格，优先在既有组件上微调并引用 DSH 自带前端组件与 CSS（如 `@deepseek-ai/dsh-client-ui-primitives`、`@deepseek-ai/dsh-client-schema-form` 与 `--dsw-*` 主题令牌）；偏离时在 `plan.md` 的 Complexity Tracking 中登记理由与对齐方式。

**Why this priority**: 前端界面直接嵌入 DSH 宿主，将前端 UI 约束写入宪章与开发文档能让后续全部前端变更自动受 Constitution Check 约束。

**Independent Test**: 审阅 `.specify/constitution.md` 原则 VI 与 `docs/development.md` 的「构建」章节，确认包含风格要求、例外记录入口与单一归属链接，且保留既有原则 I/II。

**Acceptance Scenarios**:

1. **Given** 开发者查阅 `.specify/constitution.md`，**When** 核对原则 I–VI，**Then** 既有的 `2.4.0` 原则 I/II 完整保留，原则 III 对齐用户文档与 README 规则并保留元数据同步要求，原则 VI 完整定义前端 UI 风格约束，版本为 `2.5.0`。
2. **Given** 开发者查阅 `docs/development.md` 的「构建」章节，**When** 查看前端 UI 约束说明，**Then** 通过链接指向 `../.specify/constitution.md` 原则 VI，不复述原则正文。

---

### User Story 2 - 移除 `.specify/` 上游外壳并打薄目录布局 (Priority: P1)

`.specify/` 仅保留本仓库自有的宪章、5 个产物模板、6 个 worktree 脚本与 `worktree-config.yml`，层级打薄至 `.specify/constitution.md`、`.specify/worktree-config.yml`、`.specify/templates/*.md` 与 `.specify/scripts/*.sh`；删除上游 hook 配置、上游 bash 脚本、integration 清单、双份扩展渲染源与 workflow 配置。

**Why this priority**: 上游脚本与双份扩展渲染源在 Windows 上依赖 `python3` stub 且产生额外同步负担，打薄后仓库内只维护一份自有工作流资产。

**Independent Test**: 运行 `git ls-files .specify` 确认恰好 13 个文件；在 `specs/` 与 `changelogs/` 之外搜索已删除或移动的 `.specify/` 旧路径结果为 0 处。

**Acceptance Scenarios**:

1. **Given** 变更已应用，**When** 列出 `.specify/` 下的跟踪文件，**Then** 恰好包含 `.specify/constitution.md`、`.specify/worktree-config.yml`、5 个 `.specify/templates/*.md` 与 6 个 `.specify/scripts/*.sh`，共 13 个文件。
2. **Given** 根目录 `.gitignore`，**When** 检查忽略规则，**Then** 不再包含 `.specify/extensions/*/.specify-dev/`。

---

### User Story 3 - Spec Kit 技能与主流程按分支定位并引入 `speckit-intake` (Priority: P1)

`.dsh/skills/speckit-*` 全量同步模板最新工作流：删除 extension hook 检查段，需要 feature 目录的 skill 由当前 git 分支 `<type>/<NNN>-<name>` 推出 `specs/<NNN>-<name>/` 并直接读取宪章与模板；新增 `speckit-intake` 处理流程途中的任意来源报告；`AGENTS.md` 与 `docs/development.md` 同步更新主流程入口（步骤 1 为 `speckit-worktree-create`）、阶段提交分离规则与单点维护说明。

**Why this priority**: 消除上游 bash/hook 依赖后，所有 Spec Kit 命令可在 Windows 与各宿主环境稳定执行，并具备一致的中途 issue 收口与阶段提交边界。

**Independent Test**: 检查 `.dsh/skills/speckit-*` 共 12 个 skill 中不存在 `extensions.yml` 与 `hooks.`；核对 `AGENTS.md` 与 `docs/development.md` 的主流程表、提交规则与维护说明。

**Acceptance Scenarios**:

1. **Given** Agent 处于特性分支 worktree，**When** 执行任一需要 feature 目录的 `speckit-*` skill，**Then** 直接从分支名推出 `specs/<NNN>-<name>/` 并读取 `.specify/constitution.md` 与 `.specify/templates/*.md`。
2. **Given** Agent 在非特性分支执行 `/speckit-specify`，**When** 检查当前分支，**Then** 停止并提示先运行 `/speckit-worktree-create`。
3. **Given** 流程途中收到用户、子代理汇报或自行发现的问题，**When** 按 `AGENTS.md` 主流程推进，**Then** 先经 `/speckit-intake` 记录到 `issues.md` 再分流处理。

---

### User Story 4 - Worktree 脚本与测试同步放弃清理及新路径 (Priority: P2)

`.specify/scripts/finish-worktree.sh --abandon` 支持关闭分支关联的 open PR 并删除远程分支（提供 `WORKTREE_GH` 覆盖与警告退出码 `5`）；`create-worktree.sh` 改为校验 base ref 中的 `.specify/scripts/create-worktree.sh` 与读取 `../worktree-config.yml`；`tests/worktree-extension.test.ts` 与 `tests/sync-main.test.ts` 从新路径运行并覆盖全部新增与既有场景。

**Why this priority**: 补齐模板 PR #25 的放弃清理能力并确保 worktree 脚本在新目录布局下回归通过。

**Independent Test**: 运行 `pnpm vitest run tests/sync-main.test.ts tests/worktree-extension.test.ts` 与 `pnpm full-check`，全部用例通过。

**Acceptance Scenarios**:

1. **Given** 特性分支存在 open PR 与远程分支，**When** 运行 `.specify/scripts/finish-worktree.sh --json --abandon --path <wt>`，**Then** 删除本地 worktree 与分支，关闭 open PR 并删除远程分支。
2. **Given** base ref 缺少 `.specify/scripts/create-worktree.sh`，**When** 运行 `create-worktree.sh`，**Then** 拒绝创建并报错退出。
3. **Given** 运行仓库质量门禁，**When** 执行 `pnpm format && pnpm full-check`，**Then** 全部检查与产物测试通过。

### Edge Cases

- 本仓库既有 `2.4.0` 宪章原则 I（`peerDependencies` 兼容范围）与原则 II（完整打包清单）与模板 `2.2.0` 不同：同步时保留本仓库特化内容，不回退已有原则。
- 历史 `specs/`（`023` 至 `056`）与 `changelogs/` 中已归档的旧 `.specify/` 路径属于历史记录，保持原样不改写。
- 既有 `tests/client-sidebar-file-tools.test.ts` 中的 `/repo/.specify/memory` 是虚拟文件树测试夹具数据，不属于工作流路径引用，保持原样。
- 现存其他未合并 worktree（如 `worktrees/052-sidebar-file-ops`）不在本次变更范围内，保持原样。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `.specify/` MUST 移动并精简为 `.specify/constitution.md`、`.specify/worktree-config.yml`、5 个 `.specify/templates/*.md` 与 6 个 `.specify/scripts/*.sh`，共 13 个跟踪文件。
- **FR-002**: `.specify/` 中的上游外壳文件 MUST 删除：`.specify/.gitignore`、`.specify/extensions.yml`、`.specify/extensions/`、`.specify/init-options.json`、`.specify/integration.json`、`.specify/integrations/`、`.specify/memory/`、`.specify/scripts/bash/` 与 `.specify/workflows/`。
- **FR-003**: `.specify/constitution.md` MUST 保留本仓库既有的原则 I（`2.4.0` 兼容范围规则）与原则 II（完整打包清单），在原则 III 并入用户文档/README 规则并保留 `locale/`、`rows/` 元数据同步要求，新增原则 VI（前端 UI 风格），版本号升至 `2.5.0` 并更新顶部 Sync Impact Report 与 `Last Amended`。
- **FR-004**: `.specify/scripts/` 下的 6 个脚本与 `.specify/worktree-config.yml` MUST 同步模板最新实现，包括 `create-worktree.sh` 的新配置路径与 base ref 校验，以及 `finish-worktree.sh --abandon` 关闭 open PR 并删除远程分支、`WORKTREE_GH` 覆盖与警告退出码 `5`。
- **FR-005**: `.dsh/skills/` 中的全部 12 个 `speckit-*` skill MUST 与模板同步（含新增 `speckit-intake`），移除全部 `extensions.yml` / `hooks.*` 检查段、上游 manifest/渲染源引用与上游 bash 脚本调用，改由当前 git 分支推出 `specs/<NNN>-<name>/` 并直接读取 `.specify/constitution.md` 与 `.specify/templates/*.md`，`author` 设为 `dsh-plugin-practical-tool-bundle`。
- **FR-006**: `AGENTS.md` MUST 更新 `# 开发流程`（以 `speckit-worktree-create` 为步骤 1、列出 `speckit-intake`、包含 `## 关于 speckit-intake 的说明` 与 `## 提交规则`），并将宪章链接更新为 `./.specify/constitution.md`。
- **FR-007**: `docs/development.md` MUST 在「构建」节增加宪章原则 VI 链接，更新「Spec Kit 流程」表、新路径维护说明与文件地图，更新宪章链接为 `../.specify/constitution.md`。
- **FR-008**: `docs/known-risks.md` 等其余文档中的宪章链接 MUST 更新为 `../.specify/constitution.md`。
- **FR-009**: `.gitignore` MUST 移除 `.specify/extensions/*/.specify-dev/` 条目。
- **FR-010**: `tests/sync-main.test.ts` 与 `tests/worktree-extension.test.ts` MUST 更新脚本路径指向 `.specify/scripts/` 并同步模板中 `finish-worktree.sh --abandon` 的 PR 关闭与远程清理测试用例。
- **FR-011**: `src/` 运行时源码与非 `speckit-*` 技能（`real-device-test`、`release`）MUST 保持不变。
- **FR-012**: `CHANGELOG.md` MUST 在 `## Unreleased` 下保留既有待发布条目并新增本次同步模板变更记录。

### Key Entities

- **项目宪章（`.specify/constitution.md`）**: 项目级不可协商约束，升级至 `2.5.0`，新增原则 VI（前端 UI 风格）。
- **Worktree 脚本集（`.specify/scripts/` 与 `.specify/worktree-config.yml`）**: 负责主工作区同步、占号建分支、编号唯一校验、基线同步与交付/放弃清理的自有脚本。
- **Spec Kit 技能集（`.dsh/skills/speckit-*`）**: 12 个自有工作流技能，按分支名定位 `specs/<NNN>-<name>/` 并直接读取宪章与模板。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `git ls-files .specify` 恰好输出 13 个文件路径（宪章、配置、5 个模板、6 个脚本）。
- **SC-002**: 在 `specs/`、`changelogs/` 与测试夹具（`tests/client-sidebar-file-tools.test.ts`）之外搜索旧 `.specify/` 路径或上游外壳文件名，结果为 0 处。
- **SC-003**: 在 `.dsh/skills/` 中搜索 `extensions.yml` 与 `hooks.`，结果为 0 处；`.dsh/skills/speckit-*` 含全部 12 个 skill。
- **SC-004**: `pnpm format && pnpm full-check` 退出码为 0，`tests/sync-main.test.ts` 与 `tests/worktree-extension.test.ts` 全部通过。
- **SC-005**: `git diff origin/main -- src/` 输出为空。

## Assumptions

- 模板 `dsh-plugin-template` 仓库 `main` 分支（含 PR #31 `3ecd88a`）为本次同步的权威参考。
- 本仓库已具备 `README.md` 面向用户写法与 `docs/development.md` 前端 UI 完整 URL 规范，无需改动 `README.md`。
