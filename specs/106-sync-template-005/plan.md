# Implementation Plan: 同步模板 v0.0.5 工作流与实机脚本更新

**Branch**: `chore/106-sync-template-005` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

将 `dsh-plugin-template` `v0.0.4 → v0.0.5`（PR #40 与 PR #41）的工作流加固、单次 Node 轮询优化、实机脚本 CLI 简化、`--help`/`--clean` 安全清理、直接可执行路径文档及 Git 可执行位同步到当前仓库，同时完整保留本插件在 `.dsh/skills/real-device-test/` 中的全部定制并在 `CHANGELOG.md` 记录变更。

## Technical Context

**Language/Version**: Bash (`#!/usr/bin/env bash`), Node.js (ESM `.mjs` / 内联解析), Markdown

**Primary Dependencies**: 无新增依赖；沿用仓库现有 `.specify/scripts/` 与 `.dsh/skills/` 工具链

**Storage**: N/A

**Testing**: 隔离临时 Git 仓库与模拟 `WORKTREE_GH` 验证脚本行为；`pnpm format && pnpm run full-check`（biome、tsc、vitest、build、`test:dist`）

**Target Platform**: DSH 插件仓库（Windows Git Bash / Linux / macOS）

**Project Type**: DSH 插件仓库（工作流与实机测试脚本同步）

**Performance Goals**: 轮询脚本每轮循环保持单次 Node 解析调用

**Constraints**: 遵守 `.specify/constitution.md` 原则 I–VII；禁止破坏本插件实机测试定制；禁止将工作流 shell 脚本纳入 `tests/` 单元测试

**Scale/Scope**: 修改 `.specify/scripts/`（5 个脚本含权限与逻辑）、`.dsh/skills/release/scripts/wait-ci-run.sh`、`.dsh/skills/real-device-test/`（6 个文件）与 `CHANGELOG.md`，共 13 个文件

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结果 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不修改 `package.json` 与 `pnpm-workspace.yaml` |
| II. 测试原则（范围） | PASS | 遵循原则 II 禁令，不把仓库或工作流 shell 脚本写入 `tests/`；使用独立临时环境验证脚本 |
| II. 测试原则（单元测试） | PASS | 无插件后端或前端函数变更，函数边界清单为 N/A |
| II. 测试原则（确定性） | PASS | 不影响 `tests/` 确定性套件 |
| II. 测试原则（实机验证） | PASS | 不涉及插件前端 UI、DOM、宿主装载或业务 HTTP 通信代码变更；通过临时目录校验 `gui-down.sh --clean` 安全不变量与脚本 `--help` |
| II. 测试原则（发布回归与升级提醒） | PASS | `.dsh/` 与 `.specify/` 均在 npm 发布排除清单内，`package-pack` 与 `full-check` 保持通过 |
| III. 文档结构 | PASS | 同步更新 `.dsh/skills/real-device-test/SKILL.md`、`references/pitfalls.md` 与 `CHANGELOG.md` `## Unreleased` |
| IV. 质量门禁 | PASS | 交付前运行 `pnpm format && pnpm run full-check` |
| V. 公开引用 | PASS | 所有提交文件仅含仓库相对路径与 GitHub 公网 URL，无本机盘符或绝对路径 |
| VI. 前端 UI 风格 | PASS | 不涉及前端 UI |
| VII. 脚本输出克制 | PASS | 轮询脚本保持启动、变化、零输出周期与终态单行输出，无周期刷新噪声 |

Phase 1 设计复核：无新增违例，无需填写 Complexity Tracking。

## Project Structure

### Documentation (this feature)

```text
specs/106-sync-template-005/
├── spec.md              # Feature specification (/speckit-specify)
├── research.md          # Exploration & technical decisions (/speckit-specify, /speckit-plan)
├── plan.md              # This file (/speckit-plan command output)
├── quickstart.md        # Phase 1 validation guide (/speckit-plan command)
└── tasks.md             # Task breakdown (/speckit-tasks command)
```

### Source Code (repository root)

```text
.specify/scripts/
├── create-worktree.sh   # 占号前检查目标 worktree 路径存在性
├── finish-worktree.sh   # 校验已注册 linked worktree、core.longpaths=true、rmSync 重试、先本地后删远程
├── sync-baseline.sh     # 补齐 Git 100755 可执行位
├── wait-pr-checks.sh    # 补齐 100755、每轮单次 Node 解析
└── wait-pr-merge.sh     # 补齐 100755、reviewDecision 基线、bot 过滤、单次 Node 解析

.dsh/skills/release/scripts/
└── wait-ci-run.sh       # 每轮单次 Node 解析

.dsh/skills/real-device-test/
├── SKILL.md             # 阶段 1/3/4 改为直接调用新参数，保留组合包验证表与环境变量
├── references/
│   └── pitfalls.md      # 更新第 12 行 setup-env.sh 命令示例，保留组合包排障表
└── scripts/
    ├── browser-test.mjs # 第 19 行错误提示移除 bash 前缀，保留全量端到端用例
    ├── gui-down.sh      # 补齐 100755、#!/usr/bin/env bash、--help、默认 RDT_PROFILE、--clean 安全清理
    ├── gui-up.sh        # #!/usr/bin/env bash、--help、默认 RDT_PROFILE、直调 gui-down.sh、保留 PROBE=1
    └── setup-env.sh     # #!/usr/bin/env bash、--help/--profile/默认 $PWD、直调提示、保留三项插件定制

CHANGELOG.md             # 在 ## Unreleased 补充同步说明
```

**Structure Decision**: 沿用仓库现有 `.specify/scripts/` 与 `.dsh/skills/` 目录结构，不新增配置文件或抽象层，仅做精确同步与权限补齐。

## Complexity Tracking

无偏离，不适用。
