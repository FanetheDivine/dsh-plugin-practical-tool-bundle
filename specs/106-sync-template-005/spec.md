# Feature Specification: 同步模板 v0.0.5 工作流与实机脚本更新

**Feature Branch**: `chore/106-sync-template-005`

**Created**: 2026-12-25

**Status**: Draft

**Input**: User description: "将 dsh-plugin-template 的 0.5 版本更新（0.0.4 → 0.0.5 的变更）同步到当前插件仓库 dsh-plugin-practical-tool-bundle（沿用之前同步模板提交 e3f9322 时的做法），保留本插件自己的定制。"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 加固工作流与 CI/PR 轮询脚本 (Priority: P1)

维护者在嵌套 worktree 创建、收尾清理及 PR/CI 轮询时，脚本能提前拦截本地路径冲突、校验已注册 worktree、降低循环进程开销并准确识别评审基线与 bot 评论。

**Why this priority**: worktree 创建与清理、PR 合并和 CI 等待脚本直接支撑日常研发交付，缺陷会导致远程孤儿分支、Windows 长路径清理失败或误判 PR 评审状态。

**Independent Test**: 在临时 Git 仓库与模拟 `WORKTREE_GH` 环境中分别运行 `.specify/scripts/create-worktree.sh`、`finish-worktree.sh`、`wait-pr-checks.sh`、`wait-pr-merge.sh` 与 `.dsh/skills/release/scripts/wait-ci-run.sh`，核对参数校验、退出码、单行克制输出与边界行为。

**Acceptance Scenarios**:

1. **Given** 目标目录 `worktrees/<NNN>-<slug>` 已存在，**When** 运行 `.specify/scripts/create-worktree.sh` 申请新号段，**Then** 脚本在推送远程占号前报错退出，不在远程留下孤儿占号分支。 `[Unit: N/A — 工作流 shell 脚本；通过临时 Git 仓库模拟验证]`
2. **Given** 已注册的关联 worktree 位于包含深层目录的环境中，**When** 运行 `.specify/scripts/finish-worktree.sh --merged` 且远程删分支失败，**Then** 先完成本地 worktree 与分支清理，再记录远程清理警告并以退出码 `5` 退出。 `[Unit: N/A — 工作流 shell 脚本；通过临时 Git 仓库模拟验证]`
3. **Given** PR 初始状态已存在 `CHANGES_REQUESTED` 或仅有 `[bot]` 评论，**When** 运行 `.specify/scripts/wait-pr-merge.sh`，**Then** 不将已有评审决策或 bot 评论误判为新增 `FEEDBACK`；人工新评论或新 `CHANGES_REQUESTED` 触发 `FEEDBACK` 并退出 `0`。 `[Unit: N/A — 工作流 shell 脚本；通过模拟 WORKTREE_GH 响应验证]`
4. **Given** 运行中的 PR 检查或 Actions workflow，**When** 运行 `wait-pr-checks.sh` 与 `wait-ci-run.sh`，**Then** 每轮循环仅启动单次 Node 解析，按状态变化输出单行摘要并准确返回终态退出码。 `[Unit: N/A — 工作流 shell 脚本；通过模拟 WORKTREE_GH 响应验证]`

---

### User Story 2 - 简化实机测试脚本 CLI 并保留组合包定制 (Priority: P2)

维护者执行 `real-device-test` 时，无需输入 `bash` 前缀或重复参数即可直接运行 `setup-env.sh`、`gui-up.sh` 与 `gui-down.sh`，并通过 `gui-down.sh --clean` 安全清理隔离运行目录，同时组合包专属配置、样本文件、探针环境变量与浏览器用例继续生效。

**Why this priority**: 实机测试脚本的默认参数与 `--clean` 安全清理显著降低人为操作失误风险，而保留组合包定制确保现有端到端用例不被覆盖破坏。

**Independent Test**: 在仓库根目录直接执行三个脚本的 `--help`，在隔离临时运行目录模拟 `gui-down.sh --clean` 校验安全拦截与清理行为，并检查 `setup-env.sh`、`gui-up.sh`、`browser-test.mjs`、`SKILL.md` 与 `pitfalls.md` 中的组合包定制完整存在。

**Acceptance Scenarios**:

1. **Given** 仓库位于主工作区或嵌套 worktree 根目录，**When** 直接执行 `setup-env.sh --help`、`gui-up.sh --help` 与 `gui-down.sh --help`，**Then** 三个脚本均输出简体中文用法说明并退出 `0`，无需显式 `bash` 前缀。 `[Unit: N/A — 实机 shell 脚本；通过直接调用 --help 验证]`
2. **Given** 已导出隔离环境变量且存在有效 `RDT_RUN_ROOT`，**When** 运行 `.dsh/skills/real-device-test/scripts/gui-down.sh --clean`，**Then** 在无活跃 `gui.pid` 时也能校验隔离路径不变量后安全删除 `$RDT_RUN_ROOT`。 `[Unit: N/A — 实机 shell 脚本；通过隔离临时目录验证]`
3. **Given** `RDT_RUN_ROOT` 指向用户主目录、`~/.dsh`、仓库路径或未包含 `DSH_HOME`，**When** 执行 `gui-down.sh --clean`，**Then** 拒绝删除并输出错误原因后以非零退出码退出。 `[Unit: N/A — 实机 shell 脚本；通过隔离临时目录验证]`
4. **Given** 使用本仓库 `setup-env.sh` 与 `gui-up.sh` 准备实机环境，**When** 检查生成的隔离配置与进程环境，**Then** 补丁不写根行 `config`、测试工作区包含 `src/sample.ts`、环境变量导出 `RDT_PRIMARY_REPO` 且 GUI 默认注入 `DSH_PRACTICAL_TOOLS_PROBE=1`。 `[Unit: N/A — 实机脚本定制核对]`

---

### User Story 3 - 统一直接执行命令文档、Git 可执行位与变更记录 (Priority: P3)

维护者查阅 `real-device-test` 文档、出错提示或 `CHANGELOG.md` 时，全部脚本示例与内部调用统一为直接可执行路径，所有 `.sh` 脚本具备 Git 可执行权限。

**Why this priority**: 消除 `bash` 前缀与缺失可执行位导致的跨文档不一致和直接调用失败。

**Independent Test**: 检查 `git ls-files -s -- '*.sh'` 全部条目模式为 `100755`，核对 `.dsh/skills/real-device-test/` 下文档及脚本无遗留 `bash` 引导前缀，且 `CHANGELOG.md` 的 `## Unreleased` 记录本次同步。

**Acceptance Scenarios**:

1. **Given** 仓库全部跟踪的 `.sh` 脚本，**When** 执行 `git ls-files -s -- '*.sh'`，**Then** 所有脚本索引权限均为 `100755`。 `[Unit: N/A — Git 文件模式核对]`
2. **Given** 同步完成后的 `.dsh/skills/real-device-test/` 文档与脚本，**When** 检查 `SKILL.md`、`references/pitfalls.md` 与 `scripts/browser-test.mjs`，**Then** 所有命令示例、错误提示与脚本内部调用均直接调用 `.sh` 脚本，并保留组合包验收表与提示。 `[Unit: N/A — 文档与提示一致性核对]`

---

### Edge Cases

- `setup-env.sh` 在未包含 `package.json` 的目录执行且未传入仓库路径时，立即输出明确错误并退出 `1`。
- `gui-up.sh` 与 `gui-down.sh` 遇到未知 `-*` 参数时报错并退出 `1`，支持 `--` 分隔后续位置参数。
- `finish-worktree.sh` 遇到未在 `git worktree list --porcelain` 中登记的路径或与主工作区相同的路径时拒绝清理并退出非零状态码。
- `wait-pr-checks.sh`、`wait-pr-merge.sh` 与 `wait-ci-run.sh` 面对包含换行或特殊字符的异常 JSON 时安全输出单行错误并按既定重试上限退出。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `.specify/scripts/create-worktree.sh` MUST 在推送远程占号分支前校验 `worktrees/<NNN>-<slug>` 不存在，并在已有路径冲突时释放已声明占号。
- **FR-002**: `.specify/scripts/finish-worktree.sh` MUST 校验目标为已注册关联 worktree，在 `git worktree remove` 启用 `-c core.longpaths=true` 与重试版 `node:fs` `rmSync` 回退，并将 `--merged` 模式的远程分支删除调整到本机清理之后执行（失败计入 `WARNINGS` 并以退出码 `5` 返回）。
- **FR-003**: `.specify/scripts/wait-pr-merge.sh` MUST 在基线中记录初始 `reviewDecision`、过滤 `[bot]` 与 `is_bot` 评审及评论，并与 `.specify/scripts/wait-pr-checks.sh`、`.dsh/skills/release/scripts/wait-ci-run.sh` 一起将每轮状态解析合并为单次 Node 调用。
- **FR-004**: `.dsh/skills/real-device-test/scripts/` 下的 `setup-env.sh`、`gui-up.sh`、`gui-down.sh` MUST 统一使用 `#!/usr/bin/env bash` 并支持 `--help` 与 `--` 参数分隔；`setup-env.sh` 默认取 `$PWD` 并支持 `--profile`；`gui-up.sh` 与 `gui-down.sh` 默认取 `RDT_PROFILE`；`gui-down.sh` 支持 `--clean` 校验隔离不变量后删除 `RDT_RUN_ROOT`。
- **FR-005**: 同步过程中 MUST 完整保留本插件在 `.dsh/skills/real-device-test/` 的全部定制：根行无 `config` 补丁、`test-workspace` 含 `src/sample.ts`、导出 `RDT_PRIMARY_REPO`、`gui-up.sh` 注入 `DSH_PRACTICAL_TOOLS_PROBE=1`、`browser-test.mjs` 全量用例及 `SKILL.md` / `pitfalls.md` 专属内容。
- **FR-006**: 仓库全部 `.sh` 文件的 Git 索引权限 MUST 为 `100755`；`real-device-test` 的 `SKILL.md`、`references/pitfalls.md`、`scripts/browser-test.mjs` 与脚本内部调用 MUST 改为直接执行 `.sh` 路径并移除冗余 `bash` 前缀。
- **FR-007**: `CHANGELOG.md` MUST 在 `## Unreleased` 下记录本次同步变更；交付前 `pnpm format && pnpm run full-check` MUST 以退出码 `0` 通过。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `git ls-files -s -- '*.sh'` 中全部脚本权限均为 `100755`。
- **SC-002**: 仓库 `.dsh/` 与 `.specify/` 下全部命令片段与错误提示均无调用工作流或实机 `.sh` 脚本的冗余 `bash` 前缀，且 `setup-env.sh`、`gui-up.sh`、`gui-down.sh` 均可直接执行 `--help` 并退出 `0`。
- **SC-003**: 隔离模拟测试验证 `create-worktree.sh`、`finish-worktree.sh`、`wait-pr-checks.sh`、`wait-pr-merge.sh`、`wait-ci-run.sh` 与 `gui-down.sh --clean` 全部按预期通过。
- **SC-004**: 本插件 `.dsh/skills/real-device-test/` 定制项无一丢失，`pnpm format && pnpm run full-check` 退出码为 `0`。

## Assumptions

- 本次同步基线对应 `dsh-plugin-template` `v0.0.4` 至 `v0.0.5`（PR #40 与 PR #41）；模板中属于模板示例专属的 `changelogs/CHANGE.0.0.4.md`、`changelogs/CHANGE.0.0.5.md`、`package.json` 版本号与 `specs/` 目录不引入本仓库。
- 本仓库既有历史 `specs/` 目录中的过往 `quickstart.md` 属于已归档历史记录，不在本次同步中批量改写。
- 按 `.specify/constitution.md` 原则 II，工作流与实机 shell 脚本不进入 `tests/` 单元测试套件，改以独立临时环境脚本校验结合 `full-check` 完成验证。
