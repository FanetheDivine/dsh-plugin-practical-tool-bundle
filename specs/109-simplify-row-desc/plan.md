# Implementation Plan: 精简各功能行描述文案

**Branch**: `refactor/109-simplify-row-desc` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

以用户提交 `52342ed` 的 `rows/*/locale/zh.json` 为事实源，同步对齐 `rows/{agent-optimization,claude-skills,official-features,perf-optimization,sidebar-file-tools,sweeper}/locale/en.json` 的标题与精简单句描述，同步 `README.md` 功能章节标题，并更新 `.dsh/skills/real-device-test/scripts/browser-test.mjs` 中因行标题改为 `Agent 优化` 而受影响的按钮定位。交付前通过 `pnpm format && pnpm run full-check` 与四重隔离实机测试验证 Plugins 页中英文显示及配置面板交互。

## Technical Context

**Language/Version**: JSON 静态国际化资源、Markdown 文档与 Node.js ESM 测试脚本（`>=24.9.0`）
**Primary Dependencies**: 无新增依赖
**Storage**: `rows/*/locale/{zh,en}.json`、`README.md`、`.dsh/skills/real-device-test/scripts/browser-test.mjs`、`CHANGELOG.md`
**Testing**: `pnpm format && pnpm run full-check`（含 `tests/package-pack.test.ts`）；隔离实机测试 `.dsh/skills/real-device-test`（`run-test.mjs` 与 `browser-test.mjs`）
**Target Platform**: DSH Web/Desktop 插件管理页（中文与英文语言环境）
**Project Type**: DSH 多行聚合插件包
**Performance Goals**: 无运行时开销，静态 locale JSON 保持轻量化
**Constraints**: 遵循 `.specify/constitution.md` 原则 II（不新增静态文案字面断言，打包由 `package-pack` 覆盖，UI 变更执行四重隔离实机验证）、原则 III（`README.md` 与 `CHANGELOG.md` 同步）、原则 IV（`pnpm format && pnpm run full-check`）、原则 V（仅公开引用）、原则 VII（实机脚本保持克制输出）
**Scale/Scope**: 6 份英文行元数据文件、1 份用户文档（`README.md`）、1 处实机脚本定位及对应文档、变更日志

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结论 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不改动任何依赖版本 |
| II. 测试原则（范围/单测/确定性/实机/回归） | PASS | 1. 范围：不编写静态文案、标点或 README 字面值测试；2. 单测：无纯函数逻辑改动；3. 确定性：`tests/package-pack.test.ts` 通过 `npm pack --dry-run` 确定性校验全量 `rows/*/locale/*.json` 进包；4. 实机：执行四重隔离真实 DSH 验证 Plugins 页展示与交互；5. 回归：`package-pack` 结合产物新鲜度校验覆盖发布边界 |
| III. 文档结构 | PASS | 同步更新 `README.md` 对应功能标题，合并前更新 `CHANGELOG.md` |
| IV. 质量门禁 | PASS | 交付前通过 `pnpm format && pnpm run full-check` |
| V. 公开引用 | PASS | 全部文件仅引用公网 URL 与仓库相对路径 |
| VI. 前端 UI 风格 | PASS | 仅更新宿主原生 Plugins 页读取的标题与单句描述文本，无自定义组件或样式改动 |
| VII. 脚本输出克制 | PASS | 仅修正 `browser-test.mjs` 按钮文本定位，不改动输出结构，沿用克制阶段输出 |

## Function Boundary List (Unit Tests)

本次变更仅涉及 `rows/*/locale/*.json` 静态元数据、`README.md` 与实机测试脚本定位，不新增或修改插件源码纯函数；既有 `tests/package-pack.test.ts` 持续覆盖全部 `rows/*/locale/*.json` 的 `exports` 映射与 tarball 进包边界。

## Isolated Real-Device Scenarios

遵循 `.dsh/skills/real-device-test/SKILL.md` 四重隔离约束执行：

1. 在独立 `DSH_HOME`、独立 profile、仓库外独立 workspace 中装载与 `package.json` 锁定版本一致的 `@deepseek-ai/dsh` 宿主与本插件。
2. 运行后端用例 `run-test.mjs` 验证宿主装载与产物一致性（A1–A3）。
3. 启动隔离 GUI 并运行 `browser-test.mjs`，验证全量 A/B/C/E 用例通过，特别是 `E3`（「配置 Agent 优化」面板开关）、`E5`（Plugins 明细页截图）与 `C4`（控制台零报错）。
4. 审视实机测试截图并核对 Plugins 页各功能行标题与精简描述在真实宿主中的渲染效果。

## Project Structure

### Documentation (this feature)

```text
specs/109-simplify-row-desc/
├── spec.md              # 需求规格说明
├── research.md          # 调研发现与技术决策
├── plan.md              # 本实施计划
├── quickstart.md        # 验证指南
└── tasks.md             # 任务拆分（/speckit-tasks）
```

### Source Code (repository root)

```text
rows/agent-optimization/locale/en.json       # 对齐标题与精简描述
rows/claude-skills/locale/en.json            # 对齐标题为 Claude Skill
rows/official-features/locale/en.json        # 对齐精简描述
rows/perf-optimization/locale/en.json        # 对齐精简描述
rows/sidebar-file-tools/locale/en.json       # 对齐精简描述
rows/sweeper/locale/en.json                  # 对齐精简描述
README.md                                    # 同步章节标题（Agent 优化 / Claude Skill）
.dsh/skills/real-device-test/scripts/browser-test.mjs  # 按钮定位更新为「配置 Agent 优化」
CHANGELOG.md                                 # Unreleased 补充本次调整条目
```

**Structure Decision**: 直接在既有元数据、文档与实机脚本路径原地更新，不新增目录、导出或代码模块。

## Complexity Tracking

无宪章偏离项。
