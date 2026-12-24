# Implementation Plan: 区分「简洁模式」与「性能优化」功能行图标

**Branch**: `feat/104-distinct-row-icons` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

将 `rows/lite-preset/icon.svg` 现有的蓝紫渐变闪电图标移交给 `rows/perf-optimization/icon.svg`，并为 `rows/lite-preset/icon.svg` 绘制蓝紫渐变圆角方块内谷歌 Gemini 蓝紫粉渐变圆角方块内白色谷歌 Gemini 四角星新图标。保留两行 `<title>`、本地化元数据与包导出，不改动前端逻辑与宿主配置。

## Technical Context

**Language/Version**: SVG 静态资源（随 Node.js `>=24.9.0` 插件包发布）
**Primary Dependencies**: 无新增依赖
**Storage**: `rows/lite-preset/icon.svg` 与 `rows/perf-optimization/icon.svg`
**Testing**: `pnpm test:code` / `pnpm test:dist` 打包与产物回归；隔离 Playwright 实机验证 Plugins 页行图标
**Target Platform**: DSH Web/Desktop 插件管理页
**Project Type**: DSH 多行聚合插件包
**Performance Goals**: 图标为单文件小型内联 SVG，无额外请求或运行时开销
**Constraints**: 遵循 `.specify/constitution.md` 原则 II（不新增静态资源字面断言）、原则 IV（`pnpm format && pnpm run full-check`）、原则 VI（沿用既有 36×36 渐变视觉语言）
**Scale/Scope**: 2 个 SVG 图标文件、1 项隔离实机图标可见性用例、文档与变更日志

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结论 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不调整任何依赖版本 |
| II. 测试原则 | PASS | 不新增针对 SVG 文案或路径字面值的单元测试；依赖既有 `package-pack` 产物校验与隔离实机 Plugins 页图标渲染验证 |
| III. 文档结构 | PASS | 图标图形变化不影响机制文档；仅更新 CHANGELOG 与规格文档 |
| IV. 质量门禁 | PASS | 交付前运行 `pnpm format && pnpm run full-check` |
| V. 公开引用 | PASS | 仅使用仓库相对路径 |
| VI. 前端 UI 风格 | PASS | 新图标沿用既有 36×36 圆角渐变与白色图形语言，不引入新组件 |
| VII. 脚本输出克制 | PASS | 实机用例沿用现有阶段输出与日志隔离 |

## Function Boundary List (Unit Tests)

本变更不新增或修改纯函数，无新增函数边界单测；既有 `tests/package-pack.test.ts` 继续覆盖行图标进包与导出。

## Isolated Real-Device Scenarios

遵循 `.dsh/skills/real-device-test/SKILL.md` 四重隔离约束执行：
1. 在隔离真实 DSH 宿主装载本包，打开插件管理页的「DSH 实用工具组合包」明细。
2. 读取「简洁模式」与「性能优化」两行图标元素的渲染地址与尺寸，确认两行图标均成功加载且地址不同；截取插件明细页截图留存。
3. 全流程控制台 `console.error` 与 `pageerror` 为 0。

## Project Structure

### Documentation (this feature)

```text
specs/104-distinct-row-icons/
├── spec.md              # 需求规格说明
├── research.md          # 调研发现与技术决策
├── plan.md              # 本实施计划
├── data-model.md        # 图标资产模型
├── quickstart.md        # 验证指南
└── tasks.md             # 任务拆分（/speckit-tasks）
```

### Source Code (affected files)

```text
rows/perf-optimization/icon.svg          # 替换为原简洁模式蓝紫渐变闪电图标，保留 Performance optimization 标题
rows/lite-preset/icon.svg                # 替换为蓝紫渐变圆角方块内谷歌 Gemini 蓝紫粉渐变圆角方块内白色谷歌 Gemini 四角星图标，保留 Concise mode preset 标题
CHANGELOG.md                             # 记录行图标调整
.dsh/skills/real-device-test/scripts/browser-test.mjs  # 新增 Plugins 页行图标区分实机用例
.dsh/skills/real-device-test/references/cases.md       # 记录新增实机用例
.dsh/skills/real-device-test/SKILL.md                  # 同步用例表
```

**Structure Decision**: 仅修改既有 `rows/<subpath>/icon.svg` 资产，不新增目录或导出。

## Complexity Tracking

无宪章偏离项。
