# Research: 同步模板 v0.0.5 工作流与实机脚本更新

## External References

| Source | Public URL | Cached Path |
| --- | --- | --- |
| `dsh-plugin-template` PR #40 (`63a545e`) | https://github.com/FanetheDivine/dsh-plugin-template/commit/63a545e1d82d5eb3a64c88d37a5af88228a7f3ff | N/A（仓库内同源脚本直接比对） |
| `dsh-plugin-template` PR #41 (`d2e96d6`) | https://github.com/FanetheDivine/dsh-plugin-template/commit/d2e96d6e37927a26645da98712e301323cf01a71 | N/A（仓库内同源脚本直接比对） |

## Repository Findings

- 本仓库此前已在 `4fd6d60` 同步模板 `e3f9322`（`release` skill 仓库根相对路径），当前处于 `v0.0.4` 基线。
- 模板 `v0.0.4` 至 `v0.0.5` 的有效代码与文档变更来自 PR #40（直接执行 `.sh` 脚本并补齐可执行位）与 PR #41（加固工作流与实机测试脚本）。
- Git 索引权限检查显示 `.dsh/skills/real-device-test/scripts/gui-down.sh`、`.specify/scripts/sync-baseline.sh`、`.specify/scripts/wait-pr-checks.sh` 与 `.specify/scripts/wait-pr-merge.sh` 当前文件模式为 `100644`，其余工作流与 skill 脚本已为 `100755`。
- `.specify/scripts/create-worktree.sh`、`.specify/scripts/finish-worktree.sh`、`.specify/scripts/wait-pr-checks.sh`、`.specify/scripts/wait-pr-merge.sh` 与 `.dsh/skills/release/scripts/wait-ci-run.sh` 在本仓库无定制，可直接对齐模板 `v0.0.5` 实现。
- `.dsh/skills/real-device-test/` 包含四处本插件专属定制，同步时须完整保留：
  - `scripts/setup-env.sh`：不写根行 `config`（改用包内 `cordis.patch.yml` 装载注释）；隔离 `test-workspace` 额外预置 `src/sample.ts` 与组合包 `README.md` 文案；导出 `RDT_PRIMARY_REPO`。
  - `scripts/gui-up.sh`：向隔离宿主进程默认注入 `DSH_PRACTICAL_TOOLS_PROBE=1`。
  - `scripts/browser-test.mjs`：包含组合包 `A3–A4`、`B1–B8`、`C1–C8`、`E1–E5` 全量端到端用例，仅需更新第 19 行错误提示中的 `gui-up.sh` 调用方式。
  - `SKILL.md` 与 `references/pitfalls.md`：记录组合包专属验证表、路由与环境变量说明，仅更新阶段 1/3/4 命令块及对应提示示例。
- `.specify/constitution.md` 原则 II 明确禁止测试仓库或工作流 shell 脚本，所有行为变更通过临时目录隔离模拟执行与全仓质量门禁验证。

## Technical Decisions

### Decision 1: 无定制工作流与轮询脚本直接全量对齐模板 `v0.0.5`

- **Decision**: 将 `.specify/scripts/create-worktree.sh`、`.specify/scripts/finish-worktree.sh`、`.specify/scripts/wait-pr-checks.sh`、`.specify/scripts/wait-pr-merge.sh` 与 `.dsh/skills/release/scripts/wait-ci-run.sh` 直接同步至模板 `v0.0.5`，同时为 `.specify/scripts/sync-baseline.sh`、`wait-pr-checks.sh`、`wait-pr-merge.sh` 与 `.dsh/skills/real-device-test/scripts/gui-down.sh` 补齐 Git `100755` 可执行位。
- **Rationale**: 这些脚本在本仓库无插件定制，直接同步能完整引入模板 PR #40 与 PR #41 的全部加固逻辑且降低后续同步漂移。
- **Alternatives considered**: 仅挑选部分修复补丁——被拒绝，会造成单轮多 Node 调用残留与脚本路径/权限不一致。

### Decision 2: 实机测试脚本与文档采用合并同步并保留四处插件定制

- **Decision**: 在同步 `setup-env.sh`、`gui-up.sh`、`gui-down.sh`、`browser-test.mjs`、`SKILL.md` 与 `references/pitfalls.md` 的 CLI 简化、`--help`/`--clean` 与直接调用改写时，显式保留：
  1. `setup-env.sh` 无根行 `config` 补丁、预置 `src/sample.ts`、组合包 `README.md` 与 `export RDT_PRIMARY_REPO="$PRIMARY_REPO"`；
  2. `gui-up.sh` 默认注入 `DSH_PRACTICAL_TOOLS_PROBE=1`；
  3. `browser-test.mjs` 全量组合包浏览器用例（仅更新第 19 行 `RDT_GUI_URL` 提示命令）；
  4. `SKILL.md` 与 `pitfalls.md` 中的组合包验证表、路由与环境变量文档。
- **Rationale**: 本仓库为多行组合包且通过探针路由进行实机压测与文件树 `@` 交互验收，直接覆盖会破坏实机测试可用性。
- **Alternatives considered**: 先覆盖再靠回归发现缺失——被拒绝，属于破坏既有定制的危险操作。

### Decision 3: 历史归档 `specs/` 保持原状，仅更新活文档与实机脚本

- **Decision**: 保持既有 `specs/` 历史产物与 `changelogs/` 归档不变，仅更新 `.dsh/`、`.specify/scripts/` 与 `CHANGELOG.md` 的 `## Unreleased`。
- **Rationale**: 历史 `specs/` 属于过往交付快照；按宪章原则 III 只需维护现行活文档与 `CHANGELOG.md`。
- **Alternatives considered**: 批量改写十余个历史 `specs/*/quickstart.md`——被拒绝，改动噪声大且超出本次模板脚本与实机 skill 同步范围。
