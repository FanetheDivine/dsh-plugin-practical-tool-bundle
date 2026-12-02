# Implementation Plan: 统一后台任务等待规范

**Branch**: `feat/039-job-background-wait` | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/039-job-background-wait/spec.md`

**Status**: Draft

## Open Decisions

- none

## Clarifications

### Session 2026-12-02

- [P-001] Q: 行 id 与中文标题？ -> A: `job-background-wait`，标题「后台任务等待规范」。
- [P-002] Q: 替换后的段名？ -> A: 保留宿主段名 `tool:jobs`。
- [P-003] Q: 可见性判定方式？ -> A: 读装配上下文的 `toolSet.view(scope)` 找 `job_output`。
- [P-004] Q: 装配不带 `toolSet` 时的行为？ -> A: 保持宿主原文。
- [P-005] Q: 行图标？ -> A: 新画一枚时钟暂停图标。
- [P-006] Q: 规则文本？ -> A: 采用 research.md R7 草案。
- [P-007] Q: 可见性判据取哪个工具名？ -> A: 三个 job 工具任一可见即注入，与 spec 的边缘情形一致。

## Review Record

- [2026-12-02] | Decision: Waived | Scope: current full document | Open items: none | Risks: `minimal` 预设按宿主 `complete` 机制不生效；`038` 并行新增行，合并时统一文案；宿主段名 `tool:jobs` 漂移会使替换失效；判定依赖宿主装配带 `toolSet`。用户要求由本 Agent 审查完整计划并直接进入任务拆分与实现。

## Summary

新增宿主行 `job-background-wait`，在 `system-prompt/assemble` 瀑布上把宿主 `tool:jobs` 段替换为统一的后台任务等待规则。规则要求下一步依赖慢命令时用 `run_in_background` 启动并结束回合，等完成通知后再用 `job_output` 取结果，不用 `sleep` 轮询；工具本身不改。注入按会话可见的 `job_output` 决定，因此对所有预设生效，含自建与自定义执行器预设；声明完整提示词的预设保持原样。

## Technical Context

**Language/Version**: TypeScript 6.0，Node ≥ 24.9，ESM

**Primary Dependencies**: `@deepseek-ai/cordis`（事件瀑布）、宿主 `@deepseek-ai/dsh-system-prompt` 与 `@deepseek-ai/dsh-tools`（只读其公开契约，不新增依赖）

**Storage**: N/A

**Testing**: vitest（`code` 项目）；`dist` 项目覆盖打包内容；真机验证用 `real-device-test` skill

**Target Platform**: DSH 宿主（Desktop / Web 共用宿主行）

**Project Type**: 单包插件（宿主行 + 预设声明）

**Performance Goals**: 每个模型步多一次数组遍历，段落文本 < 120 词

**Constraints**: 只改提示词段，不改工具注册、参数、执行与结果；不进入状态路由与前端

**Scale/Scope**: 1 个新行入口、2 个源文件、1 个测试文件、1 套行元数据

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 核对结果 |
| --- | --- |
| I. 宿主依赖版本 | PASS：不新增 `@deepseek-ai/*` 依赖，不触碰 `pnpm-workspace.yaml` |
| II. 测试同步 | PASS：新增 `tests/job-background-wait.test.ts`，更新 `tests/package-pack.test.ts`；计划含真机验证 |
| III. 文档结构 | PASS：README 写功能简介，`rows/` 写行元数据，`docs/how-it-works.md` 写机制，`docs/known-risks.md` 写风险，互不复述 |
| IV. 质量门禁 | PASS：实施后运行 `pnpm format && pnpm check` 与构建 |
| V. 公开引用 | PASS：新增文档只引用仓库内路径，无本机路径与私有 URL |

设计后复核：结论不变，无新增依赖与跨文档复述。

## Project Structure

### Documentation (this feature)

```text
specs/039-job-background-wait/
├── plan.md              # 本文件
├── research.md          # 机制与文本决策
├── data-model.md        # 段落、行与状态
├── quickstart.md        # 验证步骤与命令
├── checklists/
│   └── requirements.md  # 需求质量清单
├── spec.md
└── tasks.md             # /speckit-tasks 生成
```

### Source Code (repository root)

```text
src/
├── job-background-wait/
│   ├── index.ts         # 行入口：name、inject、apply 与瀑布监听
│   └── rule.ts          # 规则英文原文
├── rows.ts              # 不改
└── types.ts             # 不改

rows/job-background-wait/
├── icon.svg
└── locale/
    ├── en.json
    └── zh.json

tests/
└── job-background-wait.test.ts

cordis.patch.yml         # insert 列表新增一行
package.json             # exports 新增子路径
tsdown.config.ts         # 宿主入口表新增一项
```

**Structure Decision**: 行入口与其他宿主行同构，单目录含 `index.ts` 与一个纯文本常量文件；不新增服务，不挂前端。

### Documentation updates

| 文件 | 改动 |
| --- | --- |
| `README.md` | 新增一节功能简介，不写死行数 |
| `locale/en.json`、`locale/zh.json` | 包描述改为列出功能，不写死行数 |
| `package.json` | `description` 同上 |
| `docs/how-it-works.md` | 行表新增一行；新增本行机制小节；包结构句去掉行数 |
| `docs/known-risks.md` | `minimal` 不生效、段名漂移、工具面判定的前提 |
| `CHANGELOG.md` | 分支合并前新增条目 |
| `tests/package-pack.test.ts` | 新增入口与行资源进包断言 |

## Phase 0 Research

见 [research.md](./research.md)：替换机制、段名、可见性判定、完整提示词预设、接线点、测试策略与规则文本。

## Phase 1 Design

- [data-model.md](./data-model.md)：装配段落、行声明与判定输入的关系。
- [quickstart.md](./quickstart.md)：单测、检查与真机验证步骤。

## Complexity Tracking

无偏离宪章的复杂度项。