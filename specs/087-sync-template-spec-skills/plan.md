# Implementation Plan: 迁移插件模板 Spec Kit 流程与技能集

**Branch**: `chore/087-sync-template-spec-skills` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/087-sync-template-spec-skills/spec.md`

**Status**: Waived

## Open Decisions

无未决项。迁移范围、包级保留边界与阶段划分已与 `<dsh-plugin-template>` 比对确认，用户通过自主派发指令明确授权直接推进至合并 PR。

## Clarifications

### Session 2026-12-21

- [P-001] 实施阶段划分：Phase 1（`.specify/templates/` 同步）、Phase 2（`.dsh/skills/speckit-*` 全量对齐与废弃技能移除）、Phase 3（`AGENTS.md`、`docs/development.md` 与 `CHANGELOG.md` 同步）、Phase 4（收尾校验与 `pnpm format && pnpm run full-check`）。

## Review Record

- 2026-12-21 | Decision: Waived | Scope: current full plan | Open items: none | Risks: 迁移后 `speckit-clarify` 转为共享提问规则，`checklist-template.md` 与 `speckit-checklist` 移除；历史 `specs/` 保持原样不改写。用户自主派发指令明确授权推进至合并 PR。

## Summary

将 `<dsh-plugin-template>`（最新至 `be1267f`）的 Spec Kit 流程与技能集完整迁移到 `dsh-plugin-practical-tool-bundle`：同步 `.specify/templates/`（删除 `checklist-template.md`、新增 `research-template.md`、对齐 `spec-template.md` 与 `plan-template.md`），全量复制并覆盖对齐 11 个 `.dsh/skills/speckit-*` 技能并删除 `speckit-checklist`（保留 `release/SKILL.md` 包名与 `real-device-test/` 组合包实机用例），更新 `AGENTS.md`、`docs/development.md` 与 `CHANGELOG.md`，最后运行 `pnpm format && pnpm run full-check` 并经 PR 合并收尾。

## Technical Context

**Language/Version**: Markdown / TypeScript 6.0 / Node.js >= 24.9

**Primary Dependencies**: 无新增依赖；校验使用现有 `biome`、`typescript`、`vitest`

**Storage**: 仓库内 Markdown 模板、技能与流程文档

**Testing**: `pnpm format && pnpm run full-check`（含 `package-pack` 排除 `.dsh/` 与 `.specify/` 的发布边界回归）

**Target Platform**: 跨平台（Windows Git Bash / Linux CI Node 24）

**Project Type**: DSH 多行组合包插件（工作流模板、技能与文档同步）

**Constraints**:
- 不改动 `src/` 运行时源码、`.specify/constitution.md`、`.specify/scripts/` 与 `.github/workflows/ci.yml`
- 遵循宪章原则 II（禁止为提示词或模板静态文本新增单元测试）
- 遵循宪章原则 V（跟踪文件仅含公网 URL 与仓库内路径）

**Scale/Scope**: `.specify/templates/`、`.dsh/skills/speckit-*`、`AGENTS.md`、`docs/development.md`、`CHANGELOG.md`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 / 条款 | Phase 0 前核查 | Phase 1 设计后复核 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | N/A | N/A | 不变更 `package.json`、`pnpm-workspace.yaml` 与锁文件 |
| II. 测试原则 | PASS | PASS | 纯流程与文档迁移，不修改 `src/` 与 shell 脚本；不为提示词与静态文案新增单测；交付前运行 `full-check`（含 `package-pack`）且 `real-device-test` 保持完整可用 |
| III. 文档结构 | PASS | PASS | 遵循单一文档归属，更新 `AGENTS.md`、`docs/development.md` 与 `CHANGELOG.md` |
| IV. 质量门禁 | PASS | PASS | 交付前执行 `pnpm format && pnpm run full-check` |
| V. 公开引用 | PASS | PASS | 全部跟踪文件仅使用公网 URL 与仓库相对路径，不写入本机盘符路径 |
| VI. 前端 UI 风格 | N/A | N/A | 不修改前端 UI |
| VII. 脚本输出克制 | PASS | PASS | 不新增或修改 shell 脚本 |

## Project Structure

### Documentation (this feature)

```text
specs/087-sync-template-spec-skills/
├── checklists/requirements.md
├── spec.md
├── research.md
├── quickstart.md
├── plan.md
└── tasks.md
```

### Target Files (repository root)

```text
AGENTS.md                               # 对齐 # 开发流程（7 步主流程、issue 说明、提交规则）
CHANGELOG.md                            # Unreleased 补充迁移条目
docs/development.md                     # 对齐 Spec Kit 流程、维护说明与文件地图
.specify/templates/
├── checklist-template.md               # 删除
├── constitution-template.md            # 保持与模板一致
├── plan-template.md                    # 同步模板版本
├── research-template.md                # 新增
├── spec-template.md                    # 同步模板版本
└── tasks-template.md                   # 保持与模板一致
.dsh/skills/
├── speckit-checklist/                  # 删除
└── speckit-{analyze,clarify,constitution,converge,implement,intake,plan,specify,tasks,worktree-create,worktree-finish}/SKILL.md  # 与模板逐字节对齐
```

**Structure Decision**: 保持现有包代码、测试与脚本布局不变，仅对 `.specify/templates/`、`.dsh/skills/speckit-*`、`AGENTS.md`、`docs/development.md` 与 `CHANGELOG.md` 执行模板对齐。

## Complexity Tracking

无偏离项。
