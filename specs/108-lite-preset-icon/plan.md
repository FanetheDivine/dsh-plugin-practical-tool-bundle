# Implementation Plan: 调整简洁模式功能行图标

**Branch**: `feat/108-lite-preset-icon` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

将 `rows/lite-preset/icon.svg` 更新为无底板 26×26 居中舒展四色四角星（`S2-R1` 方案），采用 `<clipPath>` 与纯线性/径向渐变绘制 Google 蓝、红、绿、金黄四色均衡光晕。保留 36×36 `viewBox`、`role="img"`、英文 `<title>Concise mode preset</title>`、行元数据与包导出声明，并通过全量门禁与隔离实机 Plugins 页验证。

## Technical Context

**Language/Version**: SVG 静态资源（随 Node.js `>=24.9.0` 插件包发布）
**Primary Dependencies**: 无新增依赖
**Storage**: `rows/lite-preset/icon.svg`
**Testing**: `pnpm format && pnpm run full-check`（含 `tests/package-pack.test.ts`）；隔离实机测试 `.dsh/skills/real-device-test/scripts/run-test.mjs`（含 `E5` 图标用例与截图审视）
**Target Platform**: DSH Web/Desktop 插件管理页（浅色与深色主题）
**Project Type**: DSH 多行聚合插件包
**Performance Goals**: 单文件纯矢量渐变 SVG（约 1.4 KiB），无滤镜开销与额外网络请求
**Constraints**: 遵循 `.specify/constitution.md` 原则 II（不新增静态资源字面断言、涉及 UI 资产执行隔离实机验证）、原则 IV（`pnpm format && pnpm run full-check`）、原则 V（仅公开引用）、原则 VI（契合 DSH 视觉与明暗主题可读性）
**Scale/Scope**: 1 个 SVG 图标文件、规格与设计文档、隔离实机验证

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结论 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不改动任何依赖版本 |
| II. 测试原则 | PASS | 不新增静态资源字面值单测；既有 `tests/package-pack.test.ts` 覆盖进包与导出；执行四重隔离实机验证覆盖 Plugins 页真实渲染 |
| III. 文档结构 | PASS | 图标外观调整不影响机制文档与 README；CHANGELOG 留待 push/merge 前按分支规则维护 |
| IV. 质量门禁 | PASS | 交付前通过 `pnpm format && pnpm run full-check` |
| V. 公开引用 | PASS | 全部文档仅引用公网 URL 与仓库相对路径 |
| VI. 前端 UI 风格 | PASS | 沿用 36×36 独立 SVG 规范，无底板构图与同包无底板行图标一致，浅色与深色主题对比度均清晰 |
| VII. 脚本输出克制 | PASS | 不改动仓库脚本，沿用现有实机测试脚本的克制输出 |

## Function Boundary List (Unit Tests)

本次变更仅涉及静态 SVG 资产 `rows/lite-preset/icon.svg`，不新增或修改纯函数逻辑；既有 `tests/package-pack.test.ts` 持续验证 `./lite-preset/icon` 导出与打包边界。

## Isolated Real-Device Scenarios

遵循 `.dsh/skills/real-device-test/SKILL.md` 四重隔离约束执行：

1. 在独立 `DSH_HOME`、独立 profile、仓库外独立 workspace 中装载与 `package.json` 锁定版本一致的 `@deepseek-ai/dsh` 宿主与本插件。
2. 打开插件管理页并进入「DSH实用工具组合包」明细，验证 `E5` 用例：「简洁模式」与「性能优化」两行图标成功加载、地址不同、渲染宽度一致。
3. 检查实机截图 `e5-row-icons.png`，确认「简洁模式」显示无底板四色舒展四角星，与「性能优化」实心方块闪电清晰区分。
4. 确认控制台 `console.error` 与 `pageerror` 为 0。

## Project Structure

### Documentation (this feature)

```text
specs/108-lite-preset-icon/
├── spec.md              # 需求规格说明
├── research.md          # 调研发现与技术决策
├── plan.md              # 本实施计划
├── data-model.md        # 图标资产模型
├── quickstart.md        # 验证指南
└── tasks.md             # 任务拆分（/speckit-tasks）
```

### Source Code (repository root)

```text
rows/lite-preset/icon.svg   # 更新为无底板四色舒展四角星（S2-R1）
```

**Structure Decision**: 仅更新既有静态资源 `rows/lite-preset/icon.svg`，不新增目录、依赖或包导出。

## Complexity Tracking

无宪章偏离项。
