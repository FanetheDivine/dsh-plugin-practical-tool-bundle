# Implementation Plan: 同步模板发布轮询与静默构建配置

**Branch**: `chore/097-sync-template-updates` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Summary

将模板仓库 `e139547`（PR #37）与 `f6e419f`（PR #38）的有效变更同步到 `dsh-plugin-practical-tool-bundle`：把 `wait-ci-run.sh` 从 `.specify/scripts/` 迁入 `.dsh/skills/release/scripts/`，新增 `.dsh/skills/release/scripts/wait-npm-version.sh`，同步 `.dsh/skills/release/SKILL.md` 与 `docs/development.md`；在 `package.json` 的 `dev` 与 `build` 脚本中为 `tsdown` 添加 `--logLevel warn`；在 `CHANGELOG.md` 记录本次变更，并通过全量门禁与隔离脚本实测验收。

## Technical Context

**Language/Version**: Bash（`.dsh/skills/release/scripts/*.sh`）、TypeScript / Node.js >= 24.9.0，pnpm 11

**Primary Dependencies**: `tsdown`（`^0.22.14`）、`typescript`（`^6.0.3`）、`vitest`（`^4.1.10`）、`@biomejs/biome`（`^2.5.8`）

**Storage**: N/A

**Testing**: 既有 Vitest 套件（`pnpm test:code`、`pnpm test:dist`）、`pnpm format && pnpm run full-check`，以及使用临时目录模拟 `WORKTREE_GH` 与 `NPM_BIN` 的脚本实测（见 [quickstart.md](./quickstart.md)）

**Target Platform**: Windows Git Bash / POSIX Bash、Node.js CLI 与 GitHub Actions CI

**Project Type**: DSH 多行插件组合包（13 个宿主 ESM 入口 + 23 个浏览器产物）

**Performance Goals**: 保持构建耗时不劣化，`pnpm build` 中 `tsdown` 阶段正常输出降为 0 行

**Constraints**: 保留 `dsh-plugin-practical-tool-bundle` 自身多行配置与 `.dsh/skills/real-device-test/` 定制实现；仅在 `package.json`、`.dsh/skills/release/`、`.specify/scripts/`、`docs/development.md` 与 `CHANGELOG.md` 做最小精确同步

**Scale/Scope**: 移动 1 个脚本、新增 1 个脚本、更新 4 个文档/配置文件（`.dsh/skills/release/SKILL.md`、`docs/development.md`、`package.json`、`CHANGELOG.md`）

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | Phase 0 前 | Phase 1 后 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | PASS | PASS | 不修改任何 `@deepseek-ai/*` 或其他包依赖版本 |
| II.1 测试范围 | PASS | PASS | 按原则 II 不为仓库 shell 脚本或静态文档新增单测，保留全部现有测试 |
| II.2 单元测试 | PASS | PASS | 函数边界清单：无新增或修改插件源码函数（N/A）；现有 `pnpm test:code` 保持通过 |
| II.3 确定性 | PASS | PASS | 现有单测保持确定性；脚本实测使用独立临时目录和模拟 CLI，测试后清理 |
| II.4 实机验证 | PASS | PASS | 隔离实机场景：无前端 UI、DOM、宿主装载或前后端通信变更（N/A） |
| II.5 发布回归与升级提醒 | PASS | PASS | `pnpm build` 末尾继续运行 `test:dist`，不改变打包产物与 `dsh` 版本 |
| III. 文档结构 | PASS | PASS | `docs/development.md` 仅移除迁出的 `wait-ci-run.sh` 条目；`CHANGELOG.md` 在 `## Unreleased` 记录变更 |
| IV. 质量门禁 | PASS | PASS | 交付前运行 `pnpm format && pnpm run full-check` 且退出码为 0 |
| V. 公开引用 | PASS | PASS | 全部跟踪文件仅含仓库相对路径与 GitHub 公网 URL，无本机盘符路径 |
| VI. 前端 UI 风格 | PASS | PASS | 不涉及前端界面（N/A） |
| VII. 脚本输出克制 | PASS | PASS | `wait-ci-run.sh` 与 `wait-npm-version.sh` 均按单行克制输出规范实现；`dev` 与 `build` 收紧 `tsdown` info 噪音 |

## Project Structure

### Documentation (this feature)

```text
specs/097-sync-template-updates/
├── spec.md              # Feature specification (/speckit-specify)
├── research.md          # Exploration & technical decisions (/speckit-specify, /speckit-plan)
├── plan.md              # This file (/speckit-plan)
├── quickstart.md        # Runnable validation steps (/speckit-plan)
└── tasks.md             # Task breakdown (/speckit-tasks)
```

### Source Code (repository root)

```text
.specify/scripts/
└── wait-ci-run.sh                  # 移除（迁出到 release skill）

.dsh/skills/release/
├── SKILL.md                        # 更新脚本相对路径调用与超时失败处理
└── scripts/
    ├── wait-ci-run.sh              # 从 .specify/scripts/ 迁入
    └── wait-npm-version.sh         # 新增：轮询 npm 版本

docs/development.md                 # 从 .specify/scripts/ 说明中移除 wait-ci-run.sh
package.json                        # scripts.dev 与 scripts.build 的 tsdown 增加 --logLevel warn
CHANGELOG.md                        # 在 Unreleased -> Changed 下记录本次同步
```

**Structure Decision**: 变更全部落在脚本、技能文档、构建脚本与开发者文档，不新增源码模块与测试文件，省略 `data-model.md` 与 `contracts/`。

## Complexity Tracking

无宪章偏离项。
