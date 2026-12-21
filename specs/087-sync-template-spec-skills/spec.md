# Feature Specification: 迁移插件模板 Spec Kit 流程与技能集

**Feature Branch**: `chore/087-sync-template-spec-skills`

**Created**: 2026-12-21

**Status**: Waived

**Input**: User description: "将插件模板 <dsh-plugin-template> 的 spec 流程完整迁移到本项目，并把模板 `.dsh/skills` 下的全部 skill 完整复制过来（以模板版本为准，与项目现有 skill 的差异按模板对齐）。自行推进到合并 PR（实现、验证、提 PR 并合并）。"

## Open Decisions

无未决项。迁移范围与保留边界已通过模板仓库与当前仓库比对实证确认，用户通过自主派发指令明确要求自行推进至合并 PR。

## Clarifications

### Session 2026-12-21

- [Exploration] 模板仓库最新提交 `be1267f`（`037-skill-guardrails`）与前置提交 `3b5cf2b`（`034-align-official-speckit`）、`00b66b6`、`1b35c59` 对 Spec Kit 流程与模板进行了完整收敛：移除 `speckit-checklist` 与 `checklist-template.md`，移除 `spec-template.md` / `plan-template.md` 中的 `Open Decisions`、`Review Record` 与 `Status: Draft` 区块，新增 `.specify/templates/research-template.md`，并将 11 个 `speckit-*` 技能更新为精简结构与安全护栏版本。
- [Exploration] `.specify/constitution.md`（v3.0.0）、`.specify/scripts/`（9 个脚本）、`.specify/worktree-config.yml`、`.specify/templates/tasks-template.md` 与 `.specify/templates/constitution-template.md` 已在 `084-tests-scripts-constitution` 与模板对齐，本次无需改写。
- [Exploration] `.dsh/skills/release/SKILL.md` 与模板唯一差异为包名 `dsh-plugin-practical-tool-bundle`；`.dsh/skills/real-device-test/` 的四重隔离基础设施已在 `084` 与模板对齐，差异部分为本组合包专属实机用例（A1–A4、B1–B8、C1–C8、E1–E3）与 `RDT_PRIMARY_REPO` 校验。保留包名与组合包实机用例，避免破坏发版检查与实机端到端测试。

## Review Record

- 2026-12-21 | Decision: Waived | Scope: current full document | Open items: none | Risks: 历史 `specs/023-*` 至 `specs/087-*` 保留既有的 `Open Decisions` / `Review Record` 格式；后续新需求按迁移后的模板与流程执行。用户自主派发指令明确授权推进至合并 PR。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 对齐 `.specify/templates/` 模板布局与 `research-template.md` (Priority: P1)

维护者与 Agent 启动新需求时，`.specify/templates/` 提供精简后的 `spec-template.md`、`plan-template.md`、`tasks-template.md`、`constitution-template.md` 与新增的 `research-template.md`，不再包含 `checklist-template.md` 及 `Open Decisions` / `Review Record` / `Status: Draft` 门禁区块。

**Why this priority**: 产物模板直接决定后续每个特性的文档骨架与阶段职责，必须与迁移后的 `speckit-*` 技能严格匹配。

**Independent Test**: 比对 `.specify/templates/` 下 5 个文件与模板仓库内容，确认无 `checklist-template.md` 且新增 `research-template.md`。

**Acceptance Scenarios**:

1. **Given** `.specify/templates/`，**When** 同步模板仓库的最新模板文件，**Then** 删除 `checklist-template.md`，新增 `research-template.md`，`spec-template.md` 与 `plan-template.md` 与模板完全一致（移除 `Open Decisions`、`Review Record`、`Status: Draft`，`plan-template.md` 顶部链接为 `[spec.md](./spec.md)`）。 `[Unit: Function I/O]`
2. **Given** `.specify/templates/tasks-template.md` 与 `.specify/templates/constitution-template.md`，**When** 与模板仓库比对，**Then** 两者与模板保持零差异。 `[Unit: Function I/O]`

---

### User Story 2 - 迁移模板 `.dsh/skills/speckit-*` 全部技能并对齐差异 (Priority: P1)

Agent 在对话中调用 `/speckit-*` 技能时，`.dsh/skills/` 中全部 11 个 `speckit-*` 技能以模板仓库最新版本为准（含分支末段 `^[0-9]{3,}-` 校验、前置产物缺失拦截、`research-template.md` 初始化与复用、原则 V 公开引用约束、`speckit-implement` 补读 `spec.md` 与分阶段 commit 及密钥防泄、`speckit-worktree-finish` 主工作区拦截与 deliver 模式禁止强删），并移除模板已废弃的 `speckit-checklist`。

**Why this priority**: `.dsh/skills/speckit-*` 存在旧版 `Open Decisions` / `Review Record` 门禁与冗余步骤，与新模板及模板最新安全护栏不一致。

**Independent Test**: 逐一比对 `.dsh/skills/speckit-*` 与模板仓库文件，确认 11 个 `speckit-*` 技能逐字节一致，`speckit-checklist` 已删除，`release` 与 `real-device-test` 保留包级专属字段与用例。

**Acceptance Scenarios**:

1. **Given** `.dsh/skills/speckit-*` 目录，**When** 按模板版本覆盖同步并清理已废弃技能，**Then** `.dsh/skills/speckit-checklist/` 被移除，全部 11 个 `speckit-*` 技能（`speckit-analyze`、`speckit-clarify`、`speckit-constitution`、`speckit-converge`、`speckit-implement`、`speckit-intake`、`speckit-plan`、`speckit-specify`、`speckit-tasks`、`speckit-worktree-create`、`speckit-worktree-finish`）与模板完全一致。 `[Unit: Function I/O]`
2. **Given** `.dsh/skills/release/SKILL.md` 与 `.dsh/skills/real-device-test/`，**When** 核对其与模板的差异，**Then** `release/SKILL.md` 仅包名保持 `dsh-plugin-practical-tool-bundle`，`real-device-test/` 保留本组合包专属实机用例与 `RDT_PRIMARY_REPO` 校验。 `[Real-Device: DSH]`

---

### User Story 3 - 同步 `AGENTS.md`、`docs/development.md` 与 `CHANGELOG.md` 流程文档 (Priority: P2)

开发者与新会话的 Agent 查阅 `AGENTS.md` 与 `docs/development.md` 时，主流程步骤表、提交规则、Spec Kit 命令说明与文件地图与迁移后的技能和模板完全一致，且遵守宪章原则 III 单一归属与原则 V 公开引用约束。

**Why this priority**: `AGENTS.md` 与 `docs/development.md` 仍记录旧的 8 步流程（含独立 `speckit-clarify` 步骤与三节点规划门禁 commit），若不同步将导致新会话指令冲突。

**Independent Test**: 核对 `AGENTS.md`、`docs/development.md` 与 `CHANGELOG.md`，确认无失效流程描述、无 `Open Decisions` / `Review Record` / `speckit-checklist` 残留，且通过 `pnpm format && pnpm run full-check`。

**Acceptance Scenarios**:

1. **Given** `AGENTS.md` 的 `# 开发流程` 节，**When** 与模板对齐，**Then** `## 主流程` 表为 7 个步骤（`speckit-worktree-create`、`speckit-specify`、`speckit-plan`、`speckit-tasks`、`speckit-analyze`、`speckit-implement`、`speckit-worktree-finish`），`## 提交规则` 明确产生文件变更的每个步骤结束后 MUST commit、每个实施阶段对应一个 commit 与禁止历史抹除。 `[Unit: Function I/O]`
2. **Given** `docs/development.md` 的 `## Spec Kit 流程`、`## 维护 Spec Kit 流程` 与 `## 文件地图` 节，**When** 与模板对齐，**Then** 命令产出、共享提问规则引用、`research-template.md` 职责、分支末段校验说明与文件地图描述与模板一致。 `[Unit: Function I/O]`
3. **Given** 全部变更完成，**When** 运行 `pnpm format && pnpm run full-check`，**Then** 退出码为 0，打包产物测试（排除 `.dsh/` 与 `.specify/`）通过，`src/` 源码保持不变。 `[Unit: Function I/O]`

---

### Edge Cases

- 历史 `specs/023-*` 至 `specs/087-*` 与 `changelogs/` 中既有的 `Open Decisions`、`Review Record`、`speckit-checklist` 等记录属于历史归档，保持原样不改写。
- `.specify/constitution.md` v3.0.0、`.specify/scripts/`（含 `wait-*.sh`）、`.github/workflows/ci.yml`（启用 npm Trusted Publishing）及 `src/` 源码保持原样。
- 本次变更仅涉及 `.specify/templates/`、`.dsh/skills/speckit-*` 与文档，不修改 `src/` 代码、shell 脚本行为或前端界面，无需执行实机测试；按宪章原则 II 禁止为提示词或模板静态文本新增单元测试。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `.specify/templates/` MUST 与插件模板对齐：删除 `checklist-template.md`，新增 `research-template.md`，并将 `spec-template.md` 与 `plan-template.md` 同步为模板版本（移除 `Open Decisions`、`Clarifications`、`Review Record` 与 `Status: Draft` 区块，`plan-template.md` 顶部链接使用 `[spec.md](./spec.md)`）。
- **FR-002**: `.dsh/skills/speckit-checklist/` MUST 删除；`.dsh/skills/` 中全部 11 个 `speckit-*` 技能（`speckit-analyze`、`speckit-clarify`、`speckit-constitution`、`speckit-converge`、`speckit-implement`、`speckit-intake`、`speckit-plan`、`speckit-specify`、`speckit-tasks`、`speckit-worktree-create`、`speckit-worktree-finish`）MUST 完整复制模板版本覆盖对齐。
- **FR-003**: `.dsh/skills/release/SKILL.md` 与 `.dsh/skills/real-device-test/` MUST 保持模板 `3658e9f` / `be1267f` 的通用结构并保留本插件专属包名（`dsh-plugin-practical-tool-bundle`）与组合包实机测试脚本及用例。
- **FR-004**: `AGENTS.md` MUST 保留 `# 项目说明`、`# 文档索引`、`# 主工作区`、`# 发布前检查` 与 `# 写作规范` 中的包级内容，并将 `# 开发流程`（`## 主流程`、`## 关于 issue 的说明`、`## 提交规则`）完整对齐模板版本。
- **FR-005**: `docs/development.md` MUST 将 `## Spec Kit 流程`、`## 维护 Spec Kit 流程` 与 `## 文件地图` 中 `.dsh/skills/` / `.specify/` 条目同步对齐模板，保留本插件的构建、命令、测试与文件映射。
- **FR-006**: `CHANGELOG.md` MUST 在 `## Unreleased` 下补充本次 Spec Kit 流程与技能迁移记录。
- **FR-007**: 全部跟踪文件 MUST 遵守 `.specify/constitution.md` 原则 V（公开引用），不得写入本机绝对路径；交付前 MUST 通过 `pnpm format && pnpm run full-check`。

### Key Entities

- **Spec Kit 产物模板（`.specify/templates/`）**: 含 `spec-template.md`、`plan-template.md`、`tasks-template.md`、`research-template.md`、`constitution-template.md` 共 5 个模板文件。
- **Spec Kit 技能集（`.dsh/skills/speckit-*`）**: 与模板一致的 11 个工作流技能。
- **流程文档（`AGENTS.md`、`docs/development.md`）**: 定义 7 步主流程、检查点、提交规则与维护说明。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `.specify/templates/` 恰好包含 `constitution-template.md`、`plan-template.md`、`research-template.md`、`spec-template.md`、`tasks-template.md` 共 5 个文件，与模板仓库 `diff -ru` 输出为空。
- **SC-002**: `.dsh/skills/speckit-*` 恰好包含 11 个技能目录（不含 `speckit-checklist`），与模板仓库 `.dsh/skills/speckit-*` `diff -ru` 输出为空。
- **SC-003**: 在 `specs/` 与 `changelogs/` 之外搜索 `speckit-checklist`、`checklist-template`、`Open Decisions` 与 `Review Record`，结果为 0 处。
- **SC-004**: `pnpm format && pnpm run full-check` 退出码为 0，`git diff origin/main -- src/` 输出为空。

## Assumptions

- 插件模板仓库 `<dsh-plugin-template>` 当前 `main` 分支（含 `be1267f`）为本次同步的权威参考。
- `.specify/constitution.md`（v3.0.0）、`.specify/scripts/` 与 `.github/workflows/ci.yml` 已是目标形态，本次无需修改。
