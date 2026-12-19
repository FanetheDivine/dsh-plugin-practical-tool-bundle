# Implementation Plan: 简洁模式补充 subagent 与 send_message 系统提示词

**Branch**: `feat/082-lite-subagent-prompt` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/082-lite-subagent-prompt/spec.md`

**Status**: Approved

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-20

- 沿用规格澄清结论（`D-001`、`D-002`）及用户自主推进授权：在 `src/codex-behavior/prompts.ts` 的 `EXECUTION_AND_DECISIONS` 中追加两条英文规则，覆盖探索/并行任务使用 `subagent` 与 `send_message` 发消息及唤醒 `idle` / `failed` `subagent` 继续工作，不写入 `429` 字样。

## Review Record

- 2026-12-20 | Decision: Approved | Scope: current full document | Open items: none | Risks: 预设提示词改动仅作用于新建简洁模式会话；依赖 `pnpm run full-check` 覆盖构建产物与单元测试。依据：用户已批准规格并明确授权自行推进实现、验证、提 PR 与合并。

## Summary

在 `src/codex-behavior/prompts.ts` 的 `EXECUTION_AND_DECISIONS`（`codex:execution-decisions`，order `120`）追加两条静态英文行为规则，同步更新 `tests/codex-behavior.test.ts` 的核心约束断言与 `docs/how-it-works.md`、`docs/development.md`、`CHANGELOG.md`。

## Technical Context

**Language/Version**: TypeScript，Node.js 24+

**Primary Dependencies**: DSH 宿主 `systemPrompt` 服务、`src/codex-behavior/` 预设子行

**Storage**: 无

**Testing**: Vitest（`tests/codex-behavior.test.ts`、`tests/lite-preset.test.ts`）；`pnpm format && pnpm run full-check`

**Target Platform**: DSH 宿主（Windows / Linux / macOS）

**Project Type**: DSH 插件包

**Performance Goals**: 无

**Constraints**: 五段静态纯英文提示词维持 order `100`–`140`，总词数控制在 `551`–`700` 词，无模型名、品牌名或 `{{...}}` 插值

**Scale/Scope**: 1 个源码文件、1 个测试文件、2 处技术文档与 1 条变更日志

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 结果 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 无新增或变更依赖 |
| II. 测试同步 | PASS | 更新 `tests/codex-behavior.test.ts` 验证两条新增英文规则、静态文本约束与 700 词上限；纯静态文本追加，不改变插件注册或宿主装配链路，无需额外实机端到端 |
| III. 文档结构 | PASS | 同步 `docs/how-it-works.md`、`docs/development.md` 与 `CHANGELOG.md`；`README.md` 与 `rows/` 元数据无需变动 |
| IV. 质量门禁 | PASS | 实施后运行 `pnpm format && pnpm run full-check` |
| V. 公开引用 | PASS | 全部跟踪文件仅使用仓库内路径与既有标识 |
| VI. 前端 UI 风格 | PASS | 不涉及前端界面 |

## Project Structure

### Documentation (this feature)

```text
specs/082-lite-subagent-prompt/
├── plan.md
├── research.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
src/codex-behavior/prompts.ts    # 在 EXECUTION_AND_DECISIONS 追加两条英文规则
tests/codex-behavior.test.ts     # 补充两条新增规则断言
docs/how-it-works.md             # 补充 codex:execution-decisions 子代理协作说明
docs/development.md              # 同步 tests/codex-behavior.test.ts 覆盖说明
CHANGELOG.md                     # 增加未发布变更条目
```

**Structure Decision**: 复用既有 `codex-behavior` 模块、测试与文档，无新增文件。

## Complexity Tracking

无宪章偏离。
