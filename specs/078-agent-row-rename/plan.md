# Implementation Plan: 重命名 Agent 优化功能行

**Branch**: `chore/078-agent-row-rename` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/078-agent-row-rename/spec.md`

**Status**: Waived

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-19

- [D-001] Q: 「agent-tools」这一行的新标识用什么名称？ -> A: `agent-optimization`
- [D-002] Q: 行标识的改名范围覆盖哪些引用？ -> A: 全部统一改名
- [D-003] Q: 该行英文标题 `Agent tool optimizations` 是否同步修改？ -> A: 改为 `Agent optimizations`
- 用户指示自行推进，记录为对完整计划的 Waive，无未决项与风险。

## Review Record

- 2026-12-19 | Decision: Waived | Scope: current full plan | Open items: none | Risks: none

## Summary

把该功能行的中文标题改为「Agent优化」、英文标题改为 `Agent optimizations`，并把行标识与全部引用统一从 `agent-tools`、`agentTools`、`AgentTools` 改为 `agent-optimization`、`agentOptimization`、`AgentOptimization`；覆盖配置清单、包导出、构建入口与产物、行元数据目录、源码模块、探针路由、状态键、前端字典、测试、文档、README 与实机测试驱动。历史规格与归档变更记录保持原样，功能与配置不变。

## Technical Context

**Language/Version**: TypeScript (Node.js >= 24.9.0)

**Primary Dependencies**: `@deepseek-ai/schemastery`、`vitest`、`tsdown`、`biome`

**Storage**: N/A

**Testing**: `vitest`；`pnpm format && pnpm check`

**Target Platform**: DSH Web Host 与浏览器前端

**Project Type**: DSH 插件包

**Constraints**: 历史 `specs/` 与 `changelogs/` 保留旧标识；功能与配置默认值不变

**Scale/Scope**: 约 30 个跟踪文件的机械重命名与 3 份测试文件改名

## Constitution Check

- **I. 宿主依赖版本**: 不涉及依赖调整，通过。
- **II. 测试同步**: 同步更新元数据、打包、构建与功能测试并运行 `pnpm format && pnpm check`，通过。
- **III. 文档结构**: 同步更新 README、`docs/how-it-works.md`、`docs/development.md`、`docs/known-risks.md`、`docs/i18n.md` 与实机测试文档中的行名；无跨文档复述，通过。
- **IV. 质量门禁**: 运行 `pnpm format && pnpm check`，通过。
- **V. 发布前检查**: 不引入本机路径或凭据，通过。
- **VI. 前端 UI 风格**: 仅重命名配置面板入口与属性，不改界面结构与样式，通过。

## Project Structure

### Documentation (this feature)

```text
specs/078-agent-row-rename/
├── spec.md
├── checklists/requirements.md
├── research.md
├── data-model.md
├── quickstart.md
├── plan.md
└── tasks.md
```

### Source Code (repository root)

```text
package.json                                  # 导出子路径改为 agent-optimization
cordis.patch.yml                              # 行 id、name 与注释
tsdown.config.ts                              # 宿主入口与客户端分包名
rows/agent-optimization/                      # 由 rows/agent-tools/ 改名
├── icon.svg                                  # <title> 改为 Agent optimizations
└── locale/{zh,en}.json                       # 标题改为 Agent优化 / Agent optimizations
src/agent-optimization.ts                     # 由 src/agent-tools.ts 改名
src/agent-optimization/index.ts               # 由 src/agent-tools/index.ts 改名
src/agent-optimization/probe.ts               # 由 src/agent-tools/probe.ts 改名
src/client/agent-optimization.tsx             # 由 src/client/agent-tools.tsx 改名
src/client/locales.ts                         # 字典前缀改为 agentOptimization.*
src/client/status.ts                          # 状态键与分包文件名
src/rows.ts                                   # 探针路由常量、ROW_IDS、RowName
src/row-status.ts                             # 状态键
src/index.ts                                  # 探针导入与路由注册
src/{bash-instead-of-pwsh,change-workdir,job-background-wait,slim-tool-schema}/  # 探针记录函数名
src/tool-change-coordinator.ts                # recordAgentOptimizationProbe
README.md                                     # 章节标题改为「Agent优化」
docs/{how-it-works,development,known-risks,i18n}.md
.dsh/skills/real-device-test/                 # 用例、脚本与行清单中的标识与标题
tests/agent-optimization.test.ts              # 由 tests/agent-tools.test.ts 改名
tests/agent-optimization-probe.test.ts        # 由 tests/agent-tools-probe.test.ts 改名
tests/client-agent-optimization.test.ts       # 由 tests/client-agent-tools.test.ts 改名
tests/{client-bundle,client-status,dist-freshness,lite-preset,metadata,package-pack,row-status,status-route}.test.ts
tests/support/dist-freshness.ts
```

**Structure Decision**: 沿用现有单包结构，只做标识与文件名的统一替换；不改变模块边界、构建分组与功能实现。

## Complexity Tracking

无偏离宪章项。
