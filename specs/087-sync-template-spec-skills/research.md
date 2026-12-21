# Research: 迁移插件模板 Spec Kit 流程与技能集

## Repository Findings

- `.specify/constitution.md` 已是 `3.0.0`，与 `<dsh-plugin-template>` 的 `Governance`、`Spec 阶段门禁`、原则 II、原则 IV 与原则 VII 一致，保留了本仓库在原则 I、II、III 的包级扩展约束。
- `.specify/scripts/` 全部 9 个脚本与 `.specify/worktree-config.yml` 和模板仓库零差异。
- `.specify/templates/tasks-template.md` 与 `.specify/templates/constitution-template.md` 和模板仓库零差异。
- `.specify/templates/checklist-template.md` 与 `.dsh/skills/speckit-checklist/` 已在模板仓库移除；模板仓库新增 `.specify/templates/research-template.md` 并精简了 `spec-template.md`、`plan-template.md`（移除 `Open Decisions`、`Clarifications`、`Review Record`、`Status: Draft` 区块）。
- `.dsh/skills/speckit-*` 共 11 个技能在模板仓库包含最新主流程与安全护栏（`be1267f` `037-skill-guardrails` 等），且无模板专属包名或示例词。
- `.dsh/skills/release/SKILL.md` 与模板唯一差异为 `npm view dsh-plugin-practical-tool-bundle version`。
- `.dsh/skills/real-device-test/` 在 `084-tests-scripts-constitution` 已同步模板 `3658e9f`（同 `be1267f` HEAD）的四重隔离脚本架构，并针对本组合包 9 个功能行、后端路由与前端 UI 维护了专属端到端用例。

## Technical Decisions

### Decision 1: `.dsh/skills/` 中包专属技能的对齐边界

- **Decision**: 全量覆盖同步 11 个 `speckit-*` 技能并删除 `speckit-checklist`；`release/SKILL.md` 保留包名 `dsh-plugin-practical-tool-bundle`；`real-device-test/` 保留本组合包专属实机脚本与用例（通用基础设施已与模板 HEAD 对齐）。
- **Rationale**: 11 个 `speckit-*` 技能为通用流程技能，应与模板逐字节对齐；`release` 与 `real-device-test` 分别绑定 npm 包名与组合包实际行/路由/UI，直接覆写模板 `demo_echo` 与 `dsh-plugin-template` 标识会破坏发版检查与实机端到端测试。
- **Alternatives considered**: 无差别覆盖整个 `.dsh/skills/` 目录。拒绝原因：会导致 `release/SKILL.md` 查询错误包名且 `real-device-test` 失效。

### Decision 2: `AGENTS.md` 与 `docs/development.md` 的合并边界

- **Decision**: 保留本仓库 `AGENTS.md` 的 `# 项目说明`、`# 文档索引`（不含模板专属 `template-conversion.md`）、`# 主工作区`、`# 发布前检查` 与 `# 写作规范`，仅将 `# 开发流程`（`## 主流程`、`## 关于 issue 的说明`、`## 提交规则`）同步为模板形态；`docs/development.md` 同步 `## Spec Kit 流程`、`## 维护 Spec Kit 流程` 与 `## 文件地图` 的 `.dsh/skills/`、`.specify/` 说明。
- **Rationale**: 遵循宪章原则 III（单一文档归属）与原则 V（公开引用），既完整迁移模板 7 步 Spec Kit 流程，又不丢失本组合包的构建、测试、发布与文件地图说明。
- **Alternatives considered**: 整文件替换 `AGENTS.md` 与 `docs/development.md`。拒绝原因：会丢失组合包行架构与测试索引并引入模板转化文档链接。
