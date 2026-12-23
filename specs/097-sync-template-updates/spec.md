# Feature Specification: 同步模板发布轮询与静默构建配置

**Feature Branch**: `chore/097-sync-template-updates`

**Created**: 2026-12-23

**Status**: Draft

**Input**: User description: "将模板仓库最近两个 commit（e139547 / PR #37 与 f6e419f / PR #38）的有效更新同步到当前工作区仓库（dsh-plugin-practical-tool-bundle）：1. 将 wait-ci-run.sh 从 .specify/scripts/ 移入 .dsh/skills/release/scripts/，新增 wait-npm-version.sh 轮询 npm 版本，更新 release/SKILL.md 与 docs/development.md；2. package.json 的 dev 与 build 脚本为 tsdown 增加 --logLevel warn。"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 发版技能脚本内聚与 npm 版本自动轮询 (Priority: P1)

维护者在主工作区执行发版流程时，`release` skill 目录内集中管理 CI 轮询脚本与 npm 版本轮询脚本，并在发版文档中自动轮询直到 npm 上出现与 `package.json` 一致的新版本。

**Why this priority**: 发版后的 CI 等待与 npm 同步确认属于 `release` skill 的专属能力，内聚到 `.dsh/skills/release/scripts/` 并以克制输出轮询 npm 版本，避免手动反复查询与脚本分散。

**Independent Test**: 使用模拟 `WORKTREE_GH` 与 `NPM_BIN` 在非 TTY 环境下运行 `.dsh/skills/release/scripts/wait-ci-run.sh` 与 `.dsh/skills/release/scripts/wait-npm-version.sh`，验证启动、变化、零输出周期、错误重试与终态退出码；核对 `.dsh/skills/release/SKILL.md` 与 `docs/development.md` 引用一致。

**Acceptance Scenarios**:

1. **Given** `.specify/scripts/wait-ci-run.sh` 已迁入 `.dsh/skills/release/scripts/wait-ci-run.sh` 且 `.specify/scripts/` 下不再保留该文件，**When** 在非 TTY 下以模拟 `WORKTREE_GH` 运行 `.dsh/skills/release/scripts/wait-ci-run.sh`，**Then** 启动、状态变化与终态各输出 1 行信息并按结论准确退出。
2. **Given** `.dsh/skills/release/scripts/wait-npm-version.sh` 默认读取仓库根目录 `package.json` 的包名与目标版本，**When** 以模拟 `NPM_BIN` 运行该脚本且首次返回旧版本、随后返回目标版本，**Then** 仅在启动、版本变化与匹配成功时各输出 1 行信息并退出 0，超时或连续查询失败超限时输出错误原因并退出 1。
3. **Given** `.dsh/skills/release/SKILL.md` 与 `docs/development.md` 已同步更新，**When** 核对两处文档，**Then** `release/SKILL.md` 通过 `./scripts/wait-ci-run.sh` 与 `./scripts/wait-npm-version.sh` 调用脚本且在失败表说明 npm 版本轮询超时处理，`docs/development.md` 的 `.specify/scripts/` 清单不再列出 `wait-ci-run.sh`。

---

### User Story 2 - `pnpm dev` 与 `pnpm build` 收紧 `tsdown` 构建日志噪音 (Priority: P1)

开发者与 Agent 在本地监听构建或执行 `pnpm build`、`pnpm run full-check` 时，`tsdown` 跳过 `info` 级别横幅、入口列表与体积表输出，只保留警告与错误信息。

**Why this priority**: 当前仓库包含 13 个宿主入口与 23 个浏览器产物，正常构建时 `tsdown` 的 `info` 日志噪音大且易淹没真实诊断。

**Independent Test**: 运行 `pnpm build` 与在临时错误下运行构建验证，确认正常构建时 `tsdown` 阶段零冗余 info 输出且全量产物与 `test:dist` 正常通过，构建失败时错误完整输出并以非零退出码退出。

**Acceptance Scenarios**:

1. **Given** `package.json` 的 `dev` 与 `build` 脚本均为 `tsdown` 传入 `--logLevel warn`，**When** 运行 `pnpm build`，**Then** `tsdown` 阶段不输出 info 级横幅与体积表，全部宿主产物、浏览器分包与类型声明正常生成，`test:dist` 通过且退出码为 0。
2. **Given** 源码或配置存在构建警告或错误，**When** 运行 `pnpm build` 或 `pnpm dev`，**Then** 警告与错误信息按 `warn` 级别正常输出，且错误时 `pnpm build` 返回非零退出码。
3. **Given** 同步全部完成，**When** 运行 `pnpm format && pnpm run full-check`，**Then** 类型检查、lint、源码单元测试、构建与产物测试全部通过，退出码为 0。

---

### Edge Cases

- `wait-npm-version.sh` 在 `package.json` 缺失、字段为空、传入非法 `--interval`/`--timeout`/`--max-errors` 参数或未知选项时，向 stderr 输出明确错误信息并退出 1。
- `wait-npm-version.sh` 遇到瞬时查询错误时在首次失败输出 1 行重试提示，连续失败达到 `MAX_ERRORS` 时中止，未达上限期间恢复成功则重置错误计数。
- `wait-npm-version.sh` 的默认包名通过读取仓库根目录 `package.json` 动态解析，无需硬编码 `dsh-plugin-practical-tool-bundle`。
- `docs/development.md` 同步仅移除已迁出的 `wait-ci-run.sh` 条目，完整保留本仓库多行架构、`tests/` 清单与文件地图。
- 历史 `changelogs/` 与历史 `specs/` 保持原样不回溯修改。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 仓库 MUST 将 `.specify/scripts/wait-ci-run.sh` 移动到 `.dsh/skills/release/scripts/wait-ci-run.sh`，并保持逻辑不变与可执行权限。
- **FR-002**: `.dsh/skills/release/scripts/wait-npm-version.sh` MUST 从仓库 `package.json` 动态读取默认包名与版本（支持 `--package`、`--version`、`--interval`、`--timeout`、`--max-errors` 参数与 `NPM_BIN` 覆盖），并遵守克制单行输出规范。
- **FR-003**: `.dsh/skills/release/SKILL.md` MUST 更新为通过 `./scripts/wait-ci-run.sh <run-id>` 与 `./scripts/wait-npm-version.sh` 调用两个脚本，并在失败处理表中更新「npm 版本轮询超时」处理说明。
- **FR-004**: `docs/development.md` 的「维护 worktree 与轮询脚本」节 MUST 移除 `wait-ci-run.sh` 条目，同时保留组合包特有文档内容。
- **FR-005**: `package.json` 的 `dev` 与 `build` 脚本 MUST 分别为 `tsdown` 增加 `--logLevel warn`，且保持其余命令链、产物范围与 `test:dist` 参数不变。
- **FR-006**: `CHANGELOG.md` MUST 在 `## Unreleased` 下记录本次同步变更。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `.specify/scripts/wait-ci-run.sh` 不存在，`.dsh/skills/release/scripts/wait-ci-run.sh` 与 `.dsh/skills/release/scripts/wait-npm-version.sh` 均存在且可执行。
- **SC-002**: 使用模拟 `NPM_BIN` 与 `WORKTREE_GH` 验证两个脚本在启动、变化、零输出周期、错误重试与终态退出码上 100% 符合契约。
- **SC-003**: 运行 `pnpm build` 时，`tsdown` 阶段不输出 info 级横幅与体积表，全部产物与 `test:dist` 通过。
- **SC-004**: `pnpm format && pnpm run full-check` 退出码为 0。

## Assumptions

- 本次同步仅迁移模板 `e139547`（PR #37）与 `f6e419f`（PR #38）的有效变更，不覆盖 `.dsh/skills/real-device-test/` 等组合包定制文件，不复制模板自身的 `specs/` 目录。
- `tests/` 目录按宪章原则 II 不新增针对仓库 shell 脚本或静态文档的测试，改为通过显式隔离命令行实测验证脚本与构建行为。
