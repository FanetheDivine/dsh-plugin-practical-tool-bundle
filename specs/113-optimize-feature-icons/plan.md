# Implementation Plan: 优化功能行图标

**Branch**: `feat/113-optimize-feature-icons` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

按用户选定的「组合 B + B + B」方案更新插件内三个功能行的静态 SVG 图标：将 `rows/lite-preset/icon.svg` 的无底板四色四角星等比放大至 33×33 并同步缩放渐变；将 `rows/agent-optimization/icon.svg` 替换为无底板暖橙 8 齿精密齿轮与紫蓝 AI 四角星芒组合；将 `rows/experience-optimization/icon.svg` 替换为 25×25 蓝靛渐变圆角底板配三轨纯白精密调节滑块。保留 `rows/widgets/icon.svg`、`rows/official-features/icon.svg`、全部元数据与打包导出，并通过全量质量门禁与四重隔离实机验证。

## Technical Context

**Language/Version**: SVG 静态资源（随 Node.js `>=24.9.0` 插件包发布）

**Primary Dependencies**: 无新增依赖

**Storage**: `rows/lite-preset/icon.svg`、`rows/agent-optimization/icon.svg`、`rows/experience-optimization/icon.svg`

**Testing**: `pnpm format && pnpm run full-check`（含 `tests/package-pack.test.ts`）；四重隔离实机测试（`.dsh/skills/real-device-test/SKILL.md`，含 `E5` 行顺序与图标用例、`C4` 无控制台报错与 `plugin-rows-list.png` 截图核验）

**Target Platform**: DSH Web/Desktop 插件管理页（浅色与深色主题）

**Project Type**: DSH 多行聚合插件包

**Performance Goals**: 单文件纯矢量渐变 SVG（均低于 2 KiB），无 `<filter>` 滤镜开销与额外网络请求

**Constraints**: 遵循 `.specify/constitution.md` 原则 II（不新增静态资源字面断言、涉及 UI 资产执行四重隔离实机验证）、原则 III（按分支规则维护 CHANGELOG）、原则 IV（`pnpm format && pnpm run full-check`）、原则 V（仅公开引用）、原则 VI（契合 DSH 视觉与明暗主题可读性）、原则 VII（脚本输出克制）

**Scale/Scope**: 3 个功能行 SVG 图标文件、规格与设计文档、变更日志与隔离实机验证

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结论 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不改动任何依赖版本 |
| II. 测试原则（范围） | PASS | 变更限于静态 SVG 资产；不测试静态资源或源码字面值；既有 `tests/package-pack.test.ts` 覆盖进包与导出 |
| II. 测试原则（单元测试） | PASS | 无纯函数行为改动，不编写假 DOM 或静态 HTML 断言 |
| II. 测试原则（确定性） | PASS | 全量测试保持确定性运行 |
| II. 测试原则（实机验证） | PASS | 涉及 Plugins 页前端图标渲染，严格按 `.dsh/skills/real-device-test/SKILL.md` 执行四重隔离实机验证并核对截图 |
| II. 测试原则（发布回归） | PASS | `pnpm run full-check` 覆盖全量产物新鲜度与 `package-pack` tarball 进出包回归 |
| III. 文档结构 | PASS | 图标视觉优化不改变运行机制与用户操作文档；交付前按分支规则在 `CHANGELOG.md` 补充条目 |
| IV. 质量门禁 | PASS | 交付前通过 `pnpm format && pnpm run full-check`（退出码 `0`） |
| V. 公开引用 | PASS | 全部跟踪文件仅包含公网 URL 与仓库相对路径 |
| VI. 前端 UI 风格 | PASS | 遵循 36×36 独立 SVG 规范，体量与同包「小工具」「官方插件配置」协调统一，浅深主题对比度清晰 |
| VII. 脚本输出克制 | PASS | 不修改仓库脚本，沿用现有实机测试脚本的克制输出 |

## Function Boundary List (Unit Tests)

本次变更仅涉及静态 SVG 资产（`rows/lite-preset/icon.svg`、`rows/agent-optimization/icon.svg`、`rows/experience-optimization/icon.svg`），不新增或修改源码逻辑函数。既有 `tests/package-pack.test.ts` 持续验证 `./lite-preset/icon`、`./agent-optimization/icon`、`./experience-optimization/icon` 等导出声明与 `rows` 打包完整性。

## Isolated Real-Device Scenarios

遵循 `.dsh/skills/real-device-test/SKILL.md` 四重隔离约束（独立同版本 `@deepseek-ai/dsh` 包、独立 `DSH_HOME`、独立 profile 与独立仓库外 workspace）：

1. 在隔离环境中装载最新构建的本插件并启动真实 DSH 宿主与浏览器会话。
2. 执行 `browser-test.mjs` 完整校验，确认 `E5 插件明细页按目标顺序展示五行且图标互不重复` 与 `C4 控制台无 error` 通过。
3. 使用图像审视检查实机截图 `plugin-rows-list.png`，确认 5 行顺序为「简洁模式、Agent 优化、体验优化、小工具、官方插件配置」，前三行分别正确渲染 33×33 四色四角星、暖橙齿轮 + 紫蓝星芒与蓝靛三轨滑块，体量协调且轮廓清晰。
4. 清理隔离实机进程与临时环境。

## Project Structure

### Documentation (this feature)

```text
specs/113-optimize-feature-icons/
├── spec.md              # 需求规格说明
├── research.md          # 调研发现与技术决策
├── plan.md              # 本实施计划
├── data-model.md        # 图标资产规格模型
├── quickstart.md        # 验证步骤指南
└── tasks.md             # 任务清单（/speckit-tasks）
```

### Source Code (repository root)

```text
rows/
├── lite-preset/
│   └── icon.svg               # 33×33 无底板四色四角星
├── agent-optimization/
│   └── icon.svg               # 无底板暖橙 8 齿齿轮 + 紫蓝 AI 星芒
└── experience-optimization/
    └── icon.svg               # 25×25 蓝靛圆角底板 + 三轨纯白调节滑块
```

**Structure Decision**: 仅更新 3 个既有静态 SVG 资产文件，保持现有目录结构、`package.json` 导出与 `cordis.patch.yml` 行声明不变。

## Complexity Tracking

无宪章偏离项。
