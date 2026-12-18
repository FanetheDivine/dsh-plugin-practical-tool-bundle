# Implementation Plan: 简洁模式移除 ask_user_question

**Branch**: `feat/079-concise-mode-remove-askuserquestion` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/079-concise-mode-remove-askuserquestion/spec.md`

**Status**: Approved

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-19

- 范围确认：仅移除 `lite` 预设的 `tool-ask-user` 子行并同步断言、文档与变更日志。

## Review Record

- 2026-12-19 | Decision: Approved | Scope: current full document | Open items: none | Risks: none

## Summary

从 `cordis.patch.yml` 的 `lite` 预设 `config.plugins` 中删除 `tool-ask-user` 条目，保持其余 15 个子行与配置不变；同步 `tests/lite-preset.test.ts`、`docs/how-it-works.md`、`AGENTS.md` 与 `CHANGELOG.md`。

## Technical Context

**Language/Version**: TypeScript，Node.js 24+

**Primary Dependencies**: DSH 宿主 `@deepseek-ai/dsh-agent-preset` 预设注册表；预设声明位于 `cordis.patch.yml`

**Storage**: 无

**Testing**: Vitest（`tests/lite-preset.test.ts`）；`pnpm format && pnpm run full-check`

**Target Platform**: DSH 宿主（Windows / Linux / macOS）

**Project Type**: DSH 插件包

**Performance Goals**: 无

**Constraints**: 预设声明改动只影响新建会话；热替换保留旧注册

**Scale/Scope**: 1 处配置删除、1 处测试断言更新、2 处文档同步、1 条变更日志

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 结果 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不新增或修改依赖 |
| II. 测试同步 | PASS | 更新 `tests/lite-preset.test.ts` 校验 15 行清单与 `tool-ask-user` 缺失；不涉及宿主装载行为变化，无需实机端到端 |
| III. 文档结构 | PASS | 同步 `docs/how-it-works.md`、`AGENTS.md` 工具数与模块描述、`CHANGELOG.md` 未发布条目；`README.md` 与行元数据不含工具清单，无需改动 |
| IV. 质量门禁 | PASS | 实施后运行 `pnpm format && pnpm run full-check` |
| V. 公开引用 | PASS | 仅使用仓库内路径与既有术语 |
| VI. 前端 UI 风格 | PASS | 不涉及前端界面 |

## Project Structure

### Documentation (this feature)

```text
specs/079-concise-mode-remove-askuserquestion/
├── plan.md
├── research.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
cordis.patch.yml            # 删除 lite 预设的 tool-ask-user 子行
tests/lite-preset.test.ts   # 更新 15 行清单断言
docs/how-it-works.md        # 移除「提问」模块并更新工具数为 15
AGENTS.md                   # 更新简洁模式工具数
CHANGELOG.md                # 增加未发布条目
```

**Structure Decision**: 复用既有预设声明、单元测试与文档，无新增源文件。

## Complexity Tracking

无宪章偏离。
