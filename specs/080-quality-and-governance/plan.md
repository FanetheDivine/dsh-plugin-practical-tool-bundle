# Implementation Plan: 插件测试重构与 Spec 宪章治理

**Branch**: `test/080-quality-and-governance` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/080-quality-and-governance/spec.md`

**Status**: Approved

## Open Decisions

<!--
Status values:
- Draft: the current full document is not approved or waived.
- Approved: the user approved the current full document.
- Waived: the user waived the review and accepted the recorded risks.
Record each undecided question with a stable id and its dependencies.
-->

- 无未决项（所有需求与技术边界已在规格澄清与 Phase 0 调研中确定）。

## Clarifications

### Session 2026-12-19

- 所有核心边界已在 `spec.md` 中由用户明确批准：D-001(A)、D-002(A)、D-003(A)、五项测试核心原则及四项实机隔离硬约束。

## Review Record

- 2026-12-19 | Decision: Approved | Scope: current full document | Open items: none | Risks: 补强函数边界与实机用例期间可能暴露现有插件缺陷，按 speckit-intake 跟踪；首次独立安装同版本 @deepseek-ai/dsh 需访问 npm registry

## Summary

本计划将全仓测试体系重构为清晰的“纯函数输入输出与边界单测 + 最小发布防线 + 完全隔离的同版本 DSH 实机端到端测试”三层分工，同时将 `.specify/constitution.md` 升级至 v3.0.0 并同步修订全部 Spec 模板、`speckit-*` 技能、`AGENTS.md` 与 `docs/development.md`，形成全链路防退化治理闭环。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js >= 24.9 / Bash（实机隔离辅助脚本）

**Primary Dependencies**: Vitest 4.1（纯 Node 环境，零 DOM 模拟库）、Playwright 1.65（实机浏览器端到端）、`yaml` 2.9、`@deepseek-ai/dsh-*` `0.3.0-rc.2`

**Storage**: 单元测试使用按用例隔离的临时目录并在 `afterEach` 清理；实机测试使用隔离 `DSH_HOME` 与独立 `test-workspace`

**Testing**:
- `pnpm test:code`：纯 Node 函数输入输出与边界单元测试 + `dependency-versions.test.ts`
- `pnpm test:dist`：`package-pack.test.ts` + 全量动态派生的 `dist-freshness.ts`
- `.dsh/skills/real-device-test/`：隔离同版本 `@deepseek-ai/dsh` 加载当前插件并运行真实装载与浏览器端到端测试

**Target Platform**: 跨平台（Windows / Linux / macOS），单元测试零平台与外部工具假设

**Project Type**: DSH 插件包（多宿主行 + 按需分包浏览器前端）

**Performance Goals**: 移除 shell 子进程、假 DOM 与真实短延时后，`pnpm test:code` 显著提速并保持确定性零抖动

**Constraints**:
- 不新增任何 DOM/浏览器模拟依赖（零 `happy-dom`/`jsdom`/`@testing-library/react`）
- 实机测试强制隔离：与 `package.json` 锁定版本一致的独立 `@deepseek-ai/dsh`、独立 `DSH_HOME`、独立 profile、独立非仓库 workspace、绝不碰用户 `~/.dsh` 与本仓库
- 不改变插件对外功能行为（若测试发现隐藏生产缺陷，走 `speckit-intake` 登记处理）

**Scale/Scope**: 删除 11 个低价值/非插件/废弃测试与桩文件，重构 ~37 个测试与基础设施文件，重构实机测试脚本套件，更新宪章与 ~16 份 Spec 模板/技能/文档

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | Phase 0 前核查 | Phase 1 设计后复核 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | PASS | PASS | 不修改任何 `@deepseek-ai/*` 依赖版本；`dependency-versions.test.ts` 改用标准 YAML 解析进一步巩固本原则；实机脚本从 `package.json` 自动读取同一锁定版本 |
| II. 测试同步（现行 2.5.0 → 修订为 3.0.0） | DEVIATION（见 Complexity Tracking） | DEVIATION（见 Complexity Tracking） | 现行 2.5.0 第 3 条要求「单元测试 MUST 使用 `tests/helpers.ts` 的模拟 `ctx`」，与用户明确要求及本次宪章升级至 3.0.0 目标冲突，按 Governance 记入 Complexity Tracking 并由本特性同步修订宪章 |
| III. 文档结构 | PASS | PASS | 所有文档按单一归属映射更新（见 `data-model.md` 第 3 节），技术文档间仅用链接引用，不互复述；完成后按分支规则维护 CHANGELOG |
| IV. 质量门禁 | PASS | PASS | 本次实施交付前运行 `pnpm format && pnpm run full-check`（严格覆盖 `pnpm check` 与 `build` + `test:dist`），并同步将原则 IV 交付门禁升级为 `full-check` |
| V. 公开引用 | PASS | PASS | 全部新增与修改文件（含实机脚本、宪章、模板与 spec）仅使用公网 URL、仓库相对路径、占位符路径或 `127.0.0.1:<port>`，绝不写入本机绝对路径 |
| VI. 前端 UI 风格 | N/A | N/A | 本次不修改插件前端 UI 视觉或交互实现 |

## Project Structure

### Documentation (this feature)

```text
specs/080-quality-and-governance/
├── spec.md                    # 已批准的完整规格
├── plan.md                    # 本实现计划
├── research.md                # 56 文件逐一处置矩阵、单一事实源、实机隔离与治理修订研究
├── data-model.md              # 测试分层模型、实机隔离目录拓扑与文档单一归属映射
├── quickstart.md              # 门禁、零环境假设与隔离实机端到端验证步骤
├── checklists/
│   └── requirements.md        # 规格质量检查清单（10/10）
└── tasks.md                   # 待 /speckit-tasks 生成
```

### Source Code & Governance Files (repository root)

```text
.specify/
├── constitution.md            # 升级至 v3.0.0（原则 II、原则 IV 与 Governance 阶段测试门禁表）
└── templates/
    └── tasks-template.md      # 仅移除 Tests are OPTIONAL 冲突表述，其余模板保持通用

.dsh/skills/
├── speckit-tasks/SKILL.md     # 仅移除 Tests are OPTIONAL 冲突表述，其余 speckit-* 技能保持通用
├── speckit-worktree-finish/SKILL.md # 交付门禁改为引用宪章原则 IV 与原则 II
└── real-device-test/
    ├── SKILL.md               # 更新隔离实机测试流程与不变量
    ├── references/{cases,pitfalls}.md # 同步全功能行前后端实机用例矩阵与踩坑记录
    └── scripts/
        ├── setup-env.sh       # 重构：锁定同版本独立 dsh、独立 DSH_HOME、独立非仓库 workspace
        ├── register-workspace.mjs # 强制拒绝仓库/worktree 路径并支持跨平台路径规范化
        ├── gui-up.sh          # 支持独立 DSH_HOME、校验隔离 dsh 路径并记录真实 WINPID/PID
        ├── gui-down.sh        # 新增：按 gui.pid 安全停止本次测试 GUI 进程
        ├── mock-provider.mjs  # 强制使用 RDT_DSH_PKG，禁止回退全局 dsh
        ├── run-test.mjs       # 补齐全部 11 行（含 perf-optimization）与严格隔离校验
        └── browser-test.mjs   # 补齐全部前后端路由与核心前端交互实机断言

AGENTS.md                      # 同步主流程（analyze 必做条件）与交付门禁引用
docs/{development,i18n,known-risks}.md # 更新测试分层、命令清单、文件地图、i18n 与实机引用
tsdown.config.ts               # 导出构建入口与分包清单供单测/产物校验单一事实源引用
vitest.config.ts               # 保留最小无渲染 primitives 模块隔离桩 alias，启用 mock 卫生配置
tests/
├── helpers.ts                 # 精简清理死代码与废弃客户端桩
├── support/
│   ├── dist-freshness.ts      # 动态派生全量产物清单，消除漏检
│   └── pack-report.ts         # 保留
├── package-pack.test.ts       # 精简：纯进出包清单 + 动态全量产物
├── dependency-versions.test.ts # 改用标准 yaml 解析
├── dist-freshness.test.ts     # 复用单一事实源，补强过期边界
├── pack-report.test.ts        # 补强边界
└── <后端与前端纯函数行为测试>.test.ts  # 仅保留并强化输入输出与边界测试
```

**Structure Decision**: 保持本仓扁平的 `tests/*.test.ts` 与 `.dsh/skills/real-device-test/` 目录结构，不引入额外的测试子目录层级或新框架依赖，最小化维护负担。

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --- | --- | --- |
| 偏离现行宪章 2.5.0 原则 II「单元测试 MUST 使用 `tests/helpers.ts` 的模拟 `ctx`」 | 用户要求：单元测试只测插件函数输入输出与边界，删除重型假 `ctx`/假 HTTP 路由胶水，前后端通信与前端交互改由隔离 DSH 实机测试，并同步将宪章原则 II 修订升级至 v3.0.0 | 继续强制使用模拟 `ctx` 会保留大量失真模拟与假路由胶水，违背用户明确提出的五项核心测试原则 |
