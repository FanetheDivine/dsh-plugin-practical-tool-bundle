# Feature Specification: 统一 release skill 脚本调用路径

**Feature Branch**: `fix/103-release-skill-paths`

**Created**: 2026-12-24

**Status**: Draft

**Input**: User description: "同步上游模板修复：将 `.dsh/skills/release/SKILL.md` 中的 `./scripts/wait-ci-run.sh` 和 `./scripts/wait-npm-version.sh` 改为仓库根目录相对路径 `.dsh/skills/release/scripts/...`，并在 `CHANGELOG.md` 记录变更。"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 统一 release skill 命令块中的脚本路径 (Priority: P1)

维护者在仓库主工作区执行 `/release` 流程时，`.dsh/skills/release/SKILL.md` 中 `sh` 代码块的脚本调用路径直接以仓库根目录为基准，在仓库根目录直接复制执行即可解析到 `.dsh/skills/release/scripts/` 下的脚本，避免与 `.specify/scripts/` 或仓库根目录 `scripts/` 混淆。

**Why this priority**: 仓库根目录已存在 `scripts/` 目录，其余包含脚本调用的 skill 命令块均以仓库根目录为路径基准；修正 `release` skill 的命令路径可直接消除执行报错与约定冲突。

**Independent Test**: 检查 `.dsh/skills/release/SKILL.md` 中两个脚本调用命令均指向仓库根目录相对路径 `.dsh/skills/release/scripts/` 下实际存在的脚本文件，核对 `CHANGELOG.md` 已补充对应 `## Unreleased` 条目，并确认 `pnpm format && pnpm run full-check` 退出码为 0。

**Acceptance Scenarios**:

1. **Given** 维护者位于仓库主工作区根目录并加载 `release` skill，**When** 按 `.dsh/skills/release/SKILL.md` 步骤 4 与步骤 5 执行 CI 等待与 npm 版本轮询命令，**Then** 命令块使用 `.dsh/skills/release/scripts/wait-ci-run.sh <run-id>` 与 `.dsh/skills/release/scripts/wait-npm-version.sh`，且在仓库根目录直接执行时可解析到对应脚本文件。 `[Unit: N/A — 文档路径契约；通过脚本 --help 与全仓检查验证]`
2. **Given** `CHANGELOG.md` 需按分支规则记录本次变更，**When** 完成 `release` skill 路径统一，**Then** `CHANGELOG.md` 在 `## Unreleased` 下新增条目说明 `release` skill 改用仓库根目录相对路径 `.dsh/skills/release/scripts/`。 `[Unit: N/A — 文档一致性核对]`

---

### Edge Cases

- 在主工作区根目录直接执行命令块时，路径无需 `cd` 进入 `.dsh/skills/release/`，与根目录 `scripts/release-archive.mjs` 互不冲突。
- 本次变更仅涉及 `.dsh/skills/release/SKILL.md` 与 `CHANGELOG.md`，保持 `.dsh/skills/release/scripts/` 下脚本逻辑与输出契约不变，不影响 `tests/` 插件行为测试与 npm 发布产物。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `.dsh/skills/release/SKILL.md` 步骤 4 与步骤 5 的 `sh` 代码块 MUST 使用仓库根目录相对路径 `.dsh/skills/release/scripts/wait-ci-run.sh <run-id>` 与 `.dsh/skills/release/scripts/wait-npm-version.sh`。
- **FR-002**: `.dsh/skills/release/SKILL.md` 引用的全部仓库内路径 MUST 指向实际存在的文件，并遵守 `.specify/constitution.md` 原则 V。
- **FR-003**: `CHANGELOG.md` MUST 在 `## Unreleased` 下补充本次变更条目。
- **FR-004**: 仓库交付门禁 `pnpm format && pnpm run full-check` MUST 退出码为 0。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `.dsh/skills/` 下全部 `SKILL.md` 的 `sh` 命令块均使用仓库根目录相对路径，不存在 `./scripts/` 路径引用。
- **SC-002**: `release/SKILL.md` 引用的两个脚本路径在仓库根目录可直接定位并执行 `--help`，`CHANGELOG.md` 包含本次 `## Unreleased` 条目。
- **SC-003**: `pnpm format && pnpm run full-check` 退出码为 0。

## Assumptions

- 本次变更仅修正 `release` skill 的命令路径约定与 `CHANGELOG.md` 记录，保留 `wait-ci-run.sh` 和 `wait-npm-version.sh` 的脚本位置与参数接口。
- `.dsh/skills/real-device-test/SKILL.md` 中 Markdown 文档链接（`references/cases.md`、`references/pitfalls.md`）已符合 `<skill_resources>` 约定，不在本次修改范围内。
