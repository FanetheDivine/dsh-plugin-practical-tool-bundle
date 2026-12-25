# Implementation Plan: 调整后台任务等待提示词

**Branch**: `fix/107-job-wait-prompt` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

按用户确认的单次唤醒原则（Option A）更新 `src/job-background-wait/rule.ts` 中的 `JOB_WAIT_RULE` 英文规则段：慢命令后台启动并结束回合；固定延迟运行一次全时长后台 `sleep` 并结束回合；可通过 shell 检查的条件等待运行单个后台命令直到条件满足或到达终态再退出并结束回合；仅在检查需要非 shell 工具时采用间隔较长的后台 `sleep` 回合；同时将通知条款明确为不轮询后台任务本身（`do not poll it`）。同步清理 `tests/job-background-wait.test.ts` 中违反宪章原则 II 的静态提示词原文逐字断言，并通过 `pnpm format && pnpm run full-check` 验证。

## Technical Context

**Language/Version**: TypeScript 5.x（Node.js 22+ ESM）

**Primary Dependencies**: `@deepseek-ai/dsh-*` 既有锁定版本（无依赖新增或变更）

**Storage**: N/A

**Testing**: Vitest（`pnpm test:code`、`pnpm test:dist`）与 `pnpm format && pnpm run full-check`

**Target Platform**: DSH 宿主后端插件（全平台，覆盖 native 与 PTC 预设）

**Project Type**: DSH 插件包（多入口宿主功能行 + 浏览器分包）

**Performance Goals**: 保持现有 `replaceJobRule` 零额外运行时开销

**Constraints**: 遵循 `.specify/constitution.md` 全部七项原则与 `AGENTS.md` 写作规范

**Scale/Scope**: 聚焦 `src/job-background-wait/rule.ts` 与 `tests/job-background-wait.test.ts`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结果 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不修改 `package.json` 或 `pnpm-workspace.yaml` 中的依赖版本。 |
| II. 测试原则 - 范围 | PASS | 同步维护 `tests/job-background-wait.test.ts`，移除禁止的提示词/描述原文静态文案断言，仅测插件行为、`package-pack` 与 `dependency-versions`。 |
| II. 测试原则 - 单元测试 | PASS | 纯 Node 环境下运行，覆盖 `replaceJobRule`、`hasJobTools`、`declaresSdkTool`、`stripWaitParameters`、`stripWaitArgs`、`slimJobOutputDefinition`、`resolveJobOutput` 与 `apply` 的正常与边界行为。 |
| II. 测试原则 - 确定性 | PASS | 全程使用确定性内存上下文 `makeCtx`，无本机探测、无真实延时、无全局污染。 |
| II. 测试原则 - 实机验证 | PASS | 本次仅修改后端提示词常量与单测，不涉及前端 UI、用户交互、DOM、宿主装载或前后端 HTTP 通信，无需隔离实机验证。 |
| II. 测试原则 - 发布回归 | PASS | 交付前通过 `pnpm run full-check`，包含构建与 `package-pack` 新鲜度校验。 |
| III. 文档结构 | PASS | 同步更新 `src/job-background-wait/rule.ts` 顶部与常量注释；`docs/how-it-works.md` 机制描述与 `README.md` 功能摘要已准确，无重复陈述。 |
| IV. 质量门禁 | PASS | 交付前执行 `pnpm format && pnpm run full-check` 且退出码为 0。 |
| V. 公开引用 | PASS | 全部跟踪文件仅使用仓库相对路径。 |
| VI. 前端 UI 风格 | N/A | 无前端 UI 变更。 |
| VII. 脚本输出克制 | N/A | 无脚本或 skill 命令变更。 |

### 函数边界与测试清单

| 函数 / 模块 | 覆盖的正常与边界场景 |
| --- | --- |
| `src/job-background-wait/index.ts` `replaceJobRule` / `hasJobTools` / `declaresSdkTool` | 可见任一 job 工具替换 `tool:jobs`；段名/数量/顺序不变；宿主原文不再出现；PTC `tools:sdk` 顶层与新版 `tools.job_output:` 签名识别；注释伪命中不替换；无 job 工具、空 `declarations`、缺 `toolStep`、缺 `tool:jobs` 段均原样返回；动态上下文与变量保持引用不变；重复经过幂等。 |
| `src/job-background-wait/shadow.ts` `stripWaitParameters` / `stripWaitArgs` / `slimJobOutputDefinition` / `resolveJobOutput` / `installJobOutputShadows` | 移除 `wait` 与 `timeout_ms` 且不修改原对象；无目标字段返回原引用；保留 `output` / `finalizeContent` / `presentCall`；执行前剥离越界参数；原生与 PTC 同步覆盖；不可见会话跳过；`tools/change` 重同步；同名私有工具跳过；停用释放监听与影子并可重新启用。 |

## Project Structure

### Documentation (this feature)

```text
specs/107-job-wait-prompt/
├── spec.md              # Feature specification
├── research.md          # Exploration & technical decisions
├── plan.md              # This file
├── quickstart.md        # Verification steps
└── tasks.md             # Task breakdown
```

### Source Code (repository root)

```text
src/
└── job-background-wait/
    ├── rule.ts          # 更新 JOB_WAIT_RULE 英文提示词常量与注释
    ├── index.ts         # 保持不变：system-prompt/assemble 替换逻辑
    └── shadow.ts        # 保持不变：job_output 作用域影子裁剪

tests/
└── job-background-wait.test.ts  # 移除提示词原文静态断言，保持完整行为覆盖
```

**Structure Decision**: 沿用 `src/job-background-wait/` 与 `tests/job-background-wait.test.ts` 既有结构，不新增文件或构建入口。

## Complexity Tracking

无宪章偏离项。
