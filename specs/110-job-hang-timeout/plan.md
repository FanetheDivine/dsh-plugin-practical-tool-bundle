# Implementation Plan: 规避后台任务卡住导致会话无限等待

**Branch**: `fix/110-job-hang-timeout` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

按用户确认的规则结构更新 `src/job-background-wait/rule.ts` 中的 `JOB_WAIT_RULE` 英文提示词常量：将 `For a fixed delay` 移至第一条；合并慢命令与 shell 可查条件等待为第二条（运行单个后台命令并结束回合）；新增第三条提示后台命令可能一直不结束，要求在命令中设置正确的停止条件，或运行后台 `sleep` 唤起会话以检查后台命令；后三条保持任务 id 跟踪与通知等待、独立步骤并行及收尾清理。保持 `index.ts`、`shadow.ts`、`JOB_OUTPUT_DESCRIPTION` 与 `tests/job-background-wait.test.ts` 行为测试边界稳定，最终通过 `pnpm format && pnpm run full-check` 门禁。

## Technical Context

**Language/Version**: TypeScript 5.x（Node.js 24+ ESM）

**Primary Dependencies**: `@deepseek-ai/dsh-*` 既有锁定版本（无依赖变更）

**Storage**: N/A

**Testing**: Vitest（`pnpm test:code`、`pnpm test:dist`）与 `pnpm format && pnpm run full-check`

**Target Platform**: DSH 宿主后端插件（全平台，覆盖原生与 PTC 预设）

**Project Type**: DSH 插件包（多入口宿主功能行 + 浏览器分包）

**Performance Goals**: 保持现有 `replaceJobRule` 零额外运行时开销

**Constraints**: 遵循 `.specify/constitution.md` 全部七项原则与 `AGENTS.md` 写作规范

**Scale/Scope**: 聚焦 `src/job-background-wait/rule.ts`，并验证 `tests/job-background-wait.test.ts` 与全量产物

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结果 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不修改 `package.json` 或 `pnpm-workspace.yaml` 中的依赖版本。 |
| II. 测试原则 - 范围 | PASS | 同步复核 `tests/job-background-wait.test.ts` 行为覆盖，不引入禁止的提示词/静态文案原文断言。 |
| II. 测试原则 - 单元测试 | PASS | 纯 Node 环境下验证 `replaceJobRule`、`hasJobTools`、`declaresSdkTool`、`stripWaitParameters`、`stripWaitArgs`、`slimJobOutputDefinition`、`resolveJobOutput` 与 `apply` 的正常与边界行为。 |
| II. 测试原则 - 确定性 | PASS | 使用确定性内存上下文 `makeCtx`，无本机探测、无真实延时、无全局污染。 |
| II. 测试原则 - 实机验证 | PASS | 本次仅修改后端提示词常量，不涉及前端 UI、用户交互、DOM、宿主装载或前后端 HTTP 通信，无需隔离实机验证。 |
| II. 测试原则 - 发布回归 | PASS | 交付前运行 `pnpm run full-check`，包含构建与 `package-pack` 新鲜度校验。 |
| III. 文档结构 | PASS | 同步维护 `src/job-background-wait/rule.ts` 常量与注释；`docs/how-it-works.md` 机制说明与 `README.md` 简介保持准确且无重复复述。 |
| IV. 质量门禁 | PASS | 交付前通过 `pnpm format && pnpm run full-check`，退出码为 0。 |
| V. 公开引用 | PASS | 全部跟踪文件仅包含仓库相对路径。 |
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
specs/110-job-hang-timeout/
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
    ├── rule.ts          # 更新 JOB_WAIT_RULE 英文提示词常量
    ├── index.ts         # 保持不变：system-prompt/assemble 替换逻辑
    └── shadow.ts        # 保持不变：job_output 作用域影子裁剪

tests/
└── job-background-wait.test.ts  # 复核并运行完整行为测试覆盖
```

**Structure Decision**: 沿用既有 `src/job-background-wait/` 与 `tests/job-background-wait.test.ts` 结构，不新增文件或构建入口。

## Complexity Tracking

无宪章偏离项。
