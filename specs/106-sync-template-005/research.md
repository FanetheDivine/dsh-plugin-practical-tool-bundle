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
