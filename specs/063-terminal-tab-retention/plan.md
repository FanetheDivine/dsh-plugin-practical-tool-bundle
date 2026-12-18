# Implementation Plan: 终端标签页保持挂载与快速切换

**Branch**: `feat/063-terminal-tab-retention` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/063-terminal-tab-retention/spec.md`

**Status**: Approved

## Open Decisions

无未决项。

## Clarifications

### Session 2026-12-18

- 继承规格澄清：D-001 并入现有「性能优化」行；D-002 覆盖标签页切换、折叠、会话切换、浮动与全屏；D-003 静默跳过并记录日志。
- 实现选择：在现有 `src/client/perf-optimization.ts` 分包内安装终端标签页保留逻辑，不新增功能行与路由；通过 `ctx.inject(['sidebarRightTabs' as never], ...)` 获取可选宿主注册表，使用宿主既有 `keepMounted` 保留机制。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主 `terminal` 定义可扩展及 `sidebarRightTabs.get`/`subscribe` 接口；每个访问过的终端保留 xterm 实例与输出流直到标签页关闭

## Summary

宿主右侧栏终端标签页类型未声明 `keepMounted`，切换标签页会卸载终端正文、销毁 xterm 并断开输出流，切回时重建并重新连接。本变更在现有默认启用的「性能优化」前端分包中注入 `sidebarRightTabs`，为当前及后续注册的 `terminal` 标签页定义写入 `keepMounted: true`，停用「性能优化」行或卸载插件时按原属性描述符恢复。终端标签页在标签页切换、侧栏折叠、会话切换、浮动与全屏期间保持挂载与连接，关闭标签页仍释放实例。

## Technical Context

**Language/Version**: TypeScript 6 / ESNext，Node.js >= 24.9.0，React 19（宿主提供）

**Primary Dependencies**: `@deepseek-ai/cordis`、宿主 `ctx.sidebarRightTabs` 服务、`@deepseek-ai/dsh-client-ui-sidebar-right` 行为契约（不新增包依赖）、`tsdown`、`vitest`、`@biomejs/biome`

**Storage**: 无新增持久化数据

**Testing**: Vitest 单元测试（`pnpm test:code`）、构建产物测试（`pnpm test:dist`）与隔离 DSH Web 实机验证

**Target Platform**: DSH Desktop / Web（`@deepseek-ai/dsh@0.3.0-rc.2`，兼容 `0.2.2-rc.5` 的相同接口）

**Project Type**: DSH 插件组合包（多入口 ESM 宿主模块 + 浏览器主入口与按需分包）

**Performance Goals**: 切换终端标签页不再触发断开与重连，切回终端立即可见；不再重复创建 xterm 实例与拉取屏幕快照

**Constraints**: 仅修改插件仓库；不修改宿主安装包；不新增 `@deepseek-ai/*` 依赖；遵循宪章原则 I~VI

**Scale/Scope**: 修改 `src/client/perf-optimization.ts`、`tests/client-perf-optimization.test.ts`、`README.md`、`rows/perf-optimization/locale/`、`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md`；宿主与路由配置不变

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. 宿主依赖版本**：不新增或修改任何 `@deepseek-ai/*` 依赖，通过宿主服务与最小结构化接口交互。通过。
- **II. 测试同步**：在 `tests/client-perf-optimization.test.ts` 新增定义写入、晚注册补写、停用恢复、宿主已启用保持原值、冻结/接口缺失跳过与日志断言。通过。
- **III. 文档结构**：更新 `README.md` 功能说明、`rows/perf-optimization/locale/zh.json` 与 `en.json` 行描述、`docs/how-it-works.md` 机制、`docs/known-risks.md` 风险、`docs/development.md` 文件地图与 `CHANGELOG.md`。通过。
- **IV. 质量门禁**：完成后运行 `pnpm format && pnpm check` 与 `pnpm build`。通过。
- **V. 公开引用**：不引入本机路径、凭据或外部链接。通过。
- **VI. 前端 UI 风格**：不新增可见界面与样式，沿用宿主既有挂载与主题行为。通过。

## Project Structure

### Documentation (this feature)

```text
specs/063-terminal-tab-retention/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── tasks.md
└── checklists/
    └── requirements.md
```

### Source Code (repository root)

```text
src/
└── client/
    └── perf-optimization.ts

tests/
└── client-perf-optimization.test.ts

README.md
docs/
├── development.md
├── how-it-works.md
└── known-risks.md
rows/
└── perf-optimization/
    └── locale/
        ├── en.json
        └── zh.json
CHANGELOG.md
```

**Structure Decision**: 复用「性能优化」前端按需分包与现有行开关，不新增入口、行 id 或路由；`perf-optimization.ts` 同时负责样式注入与终端标签页定义保留，内部拆成可单测的独立安装函数。纯内部行为变更，无需 `contracts/`。

## Complexity Tracking

无宪章偏离项。
