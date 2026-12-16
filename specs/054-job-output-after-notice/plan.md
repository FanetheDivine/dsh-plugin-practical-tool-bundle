# Implementation Plan: 优化后台任务等待提示词并精简 job_output 工具定义

**Branch**: `fix/054-job-output-after-notice` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/054-job-output-after-notice/spec.md`

**Status**: Waived

## Open Decisions

- none

## Clarifications

### Session 2026-12-16

- 无新增待决实现项。架构与运行时边界已由规格决策 `D-001` 至 `D-006` 及代码库探索（`research.md` R1–R5）完全锁定。

## Review Record

- 2026-12-16 | Decision: Waived | Scope: current full document | Open items: none | Risks: 宿主升级调整 `tool:jobs` 段名、`tools.registered()` 或 `job_output` 工具契约时需同步适配；完整自定义提示词预设不注入 `## Background jobs` 段。用户已要求自行推进完整实现与实机验证。

## Summary

在 `job-background-wait` 功能行中完成两项成对改动：
1. 将替换宿主 `tool:jobs` 段的 `JOB_WAIT_RULE` 更新为去重定稿的 5 条英文规则，明确慢命令后台启动并结束本轮、延迟恢复时后台 `sleep` 并结束本轮、记录任务 id 与等待完成通知、并行独立步骤及通知后收尾。
2. 通过 `host.tools.registered('job_output', agent)` 解析底层 `job_output` 定义，并在每个 live Agent 作用域通过 `agent.ctx.tools.register()` 注册影子定义，统一覆盖原生预设与 PTC 预设：移除 `wait` 与 `timeout_ms` 参数、将 `description` 更新为定稿文本，并在执行包装中剥离越界传入的 `wait` / `timeout_ms` 参数。停用行时随 `ctx.effect` 一并释放监听与全部影子，无损恢复宿主原样。

## Technical Context

**Language/Version**: TypeScript 5.x（ESM，target `es2024`）

**Primary Dependencies**: `@deepseek-ai/cordis`、`@deepseek-ai/dsh-*` 宿主运行时服务（`systemPrompt`、`tools`、`agents`）；运行期 external 复用宿主实例

**Storage**: N/A（仅进程内 `Map<AgentLike, () => void>` 维护活跃影子清理函数）

**Testing**: Vitest（`pnpm test:code`、`pnpm test:dist`）+ `pnpm check` + 真实 DSH 宿主端到端验证

**Target Platform**: Node.js / DSH 桌面与网页宿主（Windows / macOS / Linux）

**Project Type**: DSH 插件包（多入口宿主功能行 + 浏览器前端产物）

**Performance Goals**: 单次装配与单次工具同步均为 O(1) 内存查找与浅拷贝，不引入 I/O 或额外异步等待

**Constraints**: 不修改宿主要求之外的依赖版本；不破坏 `job_output` 的 `output`、`finalizeContent`、`presentCall` 等宿主契约；严禁本机路径进入跟踪文件

**Scale/Scope**: 聚焦 `src/job-background-wait/` 模块、`tests/job-background-wait.test.ts` 与归属文档

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] **原则 I. 宿主依赖版本**：PASS。不新增、不升降任何 `@deepseek-ai/*` 依赖，不改动 `package.json` 依赖表与 `pnpm-workspace.yaml`。
- [x] **原则 II. 测试同步（不可协商）**：PASS。在 `tests/job-background-wait.test.ts` 同步覆盖新提示词、原生与 PTC `job_output` 影子裁剪、越界 `wait`/`timeout_ms` 剥离、`tools/change` 重同步与停用回退，使用 `tests/helpers.ts` 的 `makeCtx`；保持 package-pack 测试通过并执行实机验证。
- [x] **原则 III. 文档结构**：PASS。更新 `README.md`、`rows/job-background-wait/locale/{zh,en}.json`、`docs/how-it-works.md`、`docs/known-risks.md`、`cordis.patch.yml` 注释与 `CHANGELOG.md`，每条信息只在归属文档维护且保留文件顶部与导出的一句话注释。
- [x] **原则 IV. 质量门禁**：PASS。提交前运行 `pnpm format && pnpm check` 并全量通过。
- [x] **原则 V. 公开引用**：PASS。全部跟踪文件（含 `specs/054-job-output-after-notice/`）仅引用仓库内路径与公网 URL，无盘符或本机专属路径。

*Phase 1 设计后复检：全部五条原则均通过，无偏离项。*

## Project Structure

### Documentation (this feature)

```text
specs/054-job-output-after-notice/
├── spec.md
├── checklists/
│   └── requirements.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
src/job-background-wait/
├── rule.ts          # 提示词规则、job_output 描述、工具名与移除参数常量
├── shadow.ts        # job_output 纯变换（Schema 裁剪、描述替换、wait/timeout_ms 参数剥离）与作用域影子同步
└── index.ts         # 行入口：注册 system-prompt/assemble 监听与 job_output 影子同步

tests/
└── job-background-wait.test.ts  # 单元测试：提示词替换、原生与 PTC 影子覆盖、参数剥离、动态同步与停用回退

rows/job-background-wait/locale/
├── en.json          # 英文行元数据更新
└── zh.json          # 中文行元数据更新

docs/
├── how-it-works.md  # 后台任务等待规范行机制补充 job_output 影子说明
└── known-risks.md   # 后台任务等待规范风险补充 tools.registered 与参数结构依赖

README.md            # 后台任务等待规范简介同步
cordis.patch.yml     # job-background-wait 行注释同步
CHANGELOG.md         # Unreleased 新增本次变更条目
```

**Structure Decision**: 沿用 `src/job-background-wait/` 现有目录结构，仅新增单一职责模块 `shadow.ts` 承载 `job_output` 纯变换与作用域同步，不新增独立功能行或构建入口。

## Complexity Tracking

*无宪章偏离项。*
