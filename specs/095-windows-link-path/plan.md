# Implementation Plan: 简洁模式系统提示词 Windows 文件链接路径规范

**Branch**: `fix/095-windows-link-path` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Summary

更新简洁模式（`lite` 预设）`codex-behavior` 子行 `COMMUNICATION`（`codex:communication`，order `140`）的文件引用静态英文规则，明确说明 Windows 盘符绝对路径必须省略前导 `/`（示例 `[label](C:/path#L10)`，禁止 `/C:/path`），保留原有标准 Markdown 链接、省略 `file://`、POSIX 路径示例、GitHub `#L<n>`/`#L<n>-L<m>` 片段与 `(500, 700]` 词数预算；同步更新 `docs/how-it-works.md` 与 `CHANGELOG.md`，并通过 `pnpm format && pnpm run full-check` 完成全量质量门禁校验。

## Technical Context

**Language/Version**: TypeScript 6.0（ESM，Node.js >= 24.9.0）

**Primary Dependencies**: DSH 宿主 `systemPrompt` 服务（`@deepseek-ai/dsh-*` 0.3.0-rc.2）、`src/codex-behavior/` 预设子行

**Storage**: N/A

**Testing**: Vitest（`pnpm test:code`、`pnpm test:dist`）、Biome、TypeScript、tsdown（`pnpm format && pnpm run full-check`）

**Target Platform**: Node.js（DSH 宿主插件，跨平台 Windows / macOS / Linux）

**Project Type**: DSH 插件包（多行单包）

**Performance Goals**: 保持静态常量零运行时开销，五段总词数控制在 `(500, 700]` 预算内（698 词）

**Constraints**: 仅影响简洁模式预设；不含 `{{...}}` 插值、模型名或禁用品牌名；遵守宪章原则 II 与原则 V

**Scale/Scope**: 1 个源码文件（`src/codex-behavior/prompts.ts`）、1 个技术文档（`docs/how-it-works.md`）、1 个变更日志（`CHANGELOG.md`）

## Constitution Check

*GATE: Passed before Phase 0 and re-checked after Phase 1 design.*

| 原则 | 检查项 | 状态 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | 依赖版本对齐 | PASS | 本次不变更任何依赖版本 |
| II.1 测试范围 | 仅测插件行为、`package-pack` 与 `dependency-versions`，禁测提示词原文 | PASS | 沿用 `tests/codex-behavior.test.ts` 与 `tests/lite-preset.test.ts` 的注册契约、静态约束、词数预算与释放校验，不新增原文断言 |
| II.2 单元测试 | 纯 Node 覆盖正常输出与边界 | PASS | 覆盖段名、段序 `100`–`140`、非空、无插值/禁用品牌名、词数 `(500, 700]` 与卸载释放 5 次 |
| II.3 确定性 | 脱离宿主机环境确定性运行 | PASS | 使用 `tests/helpers.ts` 显式注入模拟 `ctx`，无外部探测或延时 |
| II.4 实机验证 | 涉及前端 UI、交互、DOM、宿主装载或 HTTP 通信时执行隔离实机测试 | PASS (N/A) | 仅更新静态后端提示词常量，不涉及前端 UI、DOM、宿主装载或 HTTP 通信；`quickstart.md` 提供可选 Windows 实机抽检步骤 |
| II.5 发布回归与升级提醒 | `package-pack` 与全量产物新鲜度校验 | PASS | 通过 `pnpm format && pnpm run full-check` 回归 `dist/codex-behavior.mjs`、`test:dist` 与打包清单；无 `dsh` 版本变更 |
| III. 文档结构 | 单一归属与同步更新 | PASS | 同步更新 `docs/how-it-works.md` 与 `CHANGELOG.md`；`README.md` 保持面向用户的简洁简介 |
| IV. 质量门禁 | 交付前通过 `pnpm format && pnpm run full-check` | PASS | 实施收尾运行完整门禁并确认退出码 0 |
| V. 公开引用 | 仅包含公网 URL、仓库内路径或占位符 | PASS | 提示词与规格仅使用 `/abs/path`、`C:/path`、`/C:/path` 占位符与仓库相对路径 |
| VI. 前端 UI 风格 | 复用 DSH 原生组件与主题令牌 | PASS (N/A) | 无前端 UI 变更 |
| VII. 脚本输出克制 | 脚本与 skill 命令片段克制输出 | PASS (N/A) | 不修改仓库脚本或 skill 命令片段 |

### 函数边界清单

| 模块 / 函数 | 验证输入与边界 | 预期输出 / 行为 |
| --- | --- | --- |
| `codex-behavior.apply(ctx)` | 注入模拟 `systemPrompt.section` | 按 `100`–`140` 升序注册 5 段非空静态英文，不含 `{{` 与禁用品牌名，五段总词数处于 `(500, 700]` 区间（698 词） |
| `codex-behavior` 卸载释放 | 触发 `ctx._dispose()` | 全部 5 个已注册 section 的 disposer 执行（计数为 5） |
| `preset-lite` 声明与注册 | 挂载 `cordis.patch.yml` 的 `preset-lite` | 维持 15 工具清单、`readLimit: 300`、`codex-behavior` 子行与重复 id 告警保护 |
| 构建与发布包回归 | `pnpm build` + `pnpm test:dist` | `dist/codex-behavior.mjs` 与类型声明新鲜有效，`package-pack` 校验通过 |

### 隔离实机场景（可选抽检）

本次仅修改静态提示词文本常量，按宪章原则 II 无需强制隔离实机验证。如需人工抽检 Windows 下模型输出与点击跳转效果，可按 [quickstart.md](./quickstart.md) 在独立 Windows 隔离 DSH 实例中新建简洁模式会话，要求模型引用工作区文件并验证链接直接以盘符开头且可点击定位。

## Project Structure

### Documentation (this feature)

```text
specs/095-windows-link-path/
├── spec.md              # 特性规格（已确认）
├── research.md          # 仓库调研与技术决策
├── plan.md              # 本实现计划
├── quickstart.md        # 自动验证与可选实机抽检指南
└── tasks.md             # 实施任务清单（/speckit-tasks 生成）
```

### Source Code (repository root)

```text
src/
└── codex-behavior/
    ├── index.ts         # 保持不变：按 100–140 注册五段提示词
    └── prompts.ts       # 更新 COMMUNICATION：补充 Windows 盘符路径规则与正反例

tests/
├── codex-behavior.test.ts  # 既有注册、静态约束、词数预算与释放单测（不增原文断言）
└── lite-preset.test.ts     # 既有简洁模式预设声明回归单测

docs/
└── how-it-works.md      # 同步 codex:communication 的 Windows 盘符路径说明

CHANGELOG.md             # 增加变更条目
```

**Structure Decision**: 沿用既有 `src/codex-behavior/` 模块结构与构建入口 `dist/codex-behavior.mjs`，无需新增源码文件或导出子路径。

## Complexity Tracking

无宪章偏离项。
