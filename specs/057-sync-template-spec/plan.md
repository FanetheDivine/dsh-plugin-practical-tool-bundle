# Implementation Plan: 同步模板 Spec Kit 与前端风格约束变更

**Branch**: `refactor/057-sync-template-spec` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/057-sync-template-spec/spec.md`

**Status**: Waived

## Open Decisions

- 无待确认决策

## Clarifications

### Session 2026-12-17

- [P-001] Q: 实施阶段的 commit 划分方式？ -> A: 划分为 5 个实施阶段，每阶段对应一个 commit：Phase 1（`.specify/` 布局打薄、删除上游外壳、worktree 脚本与 `.gitignore`）；Phase 2（`.specify/constitution.md` 升级至 `2.5.0` 并加入原则 VI）；Phase 3（`.dsh/skills/speckit-*` 全量同步）；Phase 4（`AGENTS.md` 与 `docs/` 同步）；Phase 5（`tests/`、`CHANGELOG.md` 同步与全量质量门禁验证）。
- [P-002] Q: 交付收尾如何执行 PR 合并？ -> A: 用户指令明确要求完全自行推进并合并 PR 与收尾；待 CI 全部通过后使用 `gh pr merge <PR> --squash` 合并，再回到主工作区运行 `sync-main.sh --prepare` 与 `finish-worktree.sh --merged`。

## Review Record

- 2026-12-17 | Decision: Waived | Scope: current full plan | Open items: none | Risks: 用户要求完全自行推进并包含合并 PR 与收尾，因此免除人工审查等待，且按用户指令在 CI 通过后由 Agent 合并 PR

## Summary

1. 打薄 `.specify/` 至 13 个文件并移除上游外壳，同步模板的 6 个 worktree 脚本（包含 PR #25 的 `--abandon` 关闭 PR 与删除远程分支）及 `.gitignore`。
2. 保留本仓 `2.4.0` 宪章原则 I/II，对齐原则 III 的用户文档/README 规则，新增原则 VI（前端 UI 风格），将 `.specify/constitution.md` 升至 `2.5.0`。
3. 同步全部 12 个 `.dsh/skills/speckit-*`（含新增 `speckit-intake`），移除 hook 与上游 bash 脚本依赖，改为按分支推出 `specs/<NNN>-<name>/` 并直接读取宪章与模板。
4. 更新 `AGENTS.md`、`docs/development.md` 与 `docs/known-risks.md`（前端原则 VI 链接、主流程表、提交规则、文件地图与新宪章路径）。
5. 同步 `tests/sync-main.test.ts` 与 `tests/worktree-extension.test.ts`，更新 `CHANGELOG.md`，执行全量校验、推送建 PR、等待 CI、合并 PR 并完成 worktree 收尾。

## Technical Context

**Language/Version**: TypeScript 6.0 / Bash / Markdown / Node.js >= 24.9

**Primary Dependencies**: 无新增 npm 依赖；测试依赖现有 `vitest`、`@biomejs/biome`、`typescript`

**Storage**: 仓库内 Markdown 与 Shell 脚本文件

**Testing**: `pnpm format && pnpm full-check`（含 `tests/sync-main.test.ts` 与 `tests/worktree-extension.test.ts`）

**Target Platform**: Windows (Git Bash / MSYS2) 与 Linux CI (Ubuntu / Node 24)

**Project Type**: DSH 插件包的工作流、宪章、文档与测试同步

**Performance Goals**: N/A

**Constraints**: 不修改 `src/` 运行时代码；保留本仓已有原则 I/II；仅使用公网 URL 与仓库内路径

**Scale/Scope**: `.specify/`、`.dsh/skills/speckit-*`、`AGENTS.md`、`docs/`、`tests/sync-main.test.ts`、`tests/worktree-extension.test.ts`、`.gitignore`、`CHANGELOG.md`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] **原则 I. 宿主依赖版本**：不变更 `package.json`、`pnpm-workspace.yaml` 与锁文件，既有 `2.4.0` 规则在修订后的 `.specify/constitution.md` 中完整保留。
- [x] **原则 II. 测试同步（不可协商）**：同步更新 `tests/sync-main.test.ts` 与 `tests/worktree-extension.test.ts` 覆盖新脚本路径与 `--abandon` PR/远程清理行为；打包清单保持不变。
- [x] **原则 III. 文档结构**：遵循单一归属，前端 UI 约束写入宪章原则 VI，`docs/development.md` 仅用链接引用；`AGENTS.md` 与 `docs/known-risks.md` 同步更新链接与主流程；`CHANGELOG.md` 在推送前补充条目。
- [x] **原则 IV. 质量门禁**：各阶段验证相关检查，最终执行 `pnpm format && pnpm full-check`。
- [x] **原则 V. 公开引用**：全部新增或修改文档、skill 与 spec 仅使用仓库内路径与公网 URL，不引入本机盘符路径。
- [x] **原则 VI. 前端 UI 风格（本次同步新增）**：本次不改动 `src/client/` 实现，将原则 VI 纳入宪章并在 `docs/development.md` 建立链接引用。

*Phase 1 设计后复检：全部条款通过，无偏离 Complexity Tracking 项。*

## Project Structure

### Documentation (this feature)

```text
specs/057-sync-template-spec/
├── checklists/
│   └── requirements.md
├── spec.md
├── research.md
├── plan.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
.gitignore
AGENTS.md
CHANGELOG.md
.specify/
├── constitution.md
├── worktree-config.yml
├── scripts/
│   ├── check-spec-number.sh
│   ├── create-worktree.sh
│   ├── finish-worktree.sh
│   ├── spec-number-lib.sh
│   ├── sync-baseline.sh
│   └── sync-main.sh
└── templates/
    └── *.md
.dsh/skills/speckit-*/SKILL.md
docs/
├── development.md
└── known-risks.md
tests/
├── sync-main.test.ts
└── worktree-extension.test.ts
```

**Structure Decision**: 保持 `src/` 运行时源码不变，仅同步工作流目录、宪章、技能、文档与配套测试。

## Complexity Tracking

无偏离项。
