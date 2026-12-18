# Implementation Plan: 性能优化行与前端性能治理

**Branch**: `feat/062-perf-optimization-row` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/062-perf-optimization-row/spec.md`

**Status**: Waived

## Open Decisions

无未决项。

## Clarifications

### Session 2026-12-18

- 继承规格澄清结论：`D-001 = A`、`D-002 = A`、`D-003 = A`，且不建立合并观察器；用户授权自行实现并进行实机测试、保留现场供查看。

## Review Record

- 2026-12-18 | Decision: Waived | Scope: current full document | Open items: none | Risks: 纯 CSS 伪元素 `@` 位于宿主 `.accessory` 行右端，点击时校验可用性并通过提示告知；`setSearchPreferences` 桥接依赖宿主 slot 注册项结构，结构不匹配时静默跳过且不做 DOM 兜底同步；`hidden-files` 不使用 `MutationObserver`，全插件仅 `editable-document` 保留收敛至 `[data-rightbar-col]` 的监听。

## Summary

本次变更在 `dsh-plugin-practical-tool-bundle` 中完成六项改进：
1. 调整 `cordis.patch.yml` 行顺序，将 `claude-skills` 与 `restart-button` 移至 `session-sweeper` 之上，在 `preset-lite` 后新增默认启用的独立功能行 `perf-optimization`（「性能优化」）。
2. 新增 `perf-optimization` 宿主空壳行与前端按需分包 `client.perf-optimization.js`，启用时注入 CSS 禁用包含 `[data-rightbar-col]` 的 `[data-animating]` 容器过渡动画，停用时清理样式。
3. 将 `hover-mention.ts` 重构为纯 CSS 伪元素挂载于宿主行尾 `.accessory::after`，移除其 `MutationObserver` 与每行 DOM 注入，点击 `.accessory` 时拦截冒泡并插入路径引用。
4. 重构 `hidden-files.ts`（含 `I-001` 修订）：删除全部 `MutationObserver`、隐藏文件夹半透明样式、模拟三连点与降级 DOM 兜底同步，仅保留经 `ctx.slots.entries('sidebar.right.pane.tab')` 调用宿主 `setSearchPreferences` 直接同步工作区 `showHidden`、订阅工作区/会话变化与用户手动关闭记忆；仅 `editable-document.tsx` 保留收敛至 `[data-rightbar-col]` 的观察器（菜单弹层仅做 `document.body` 浅层直子监听）。
5. 将 `src/client/status.ts` 的 `WATCH_INTERVAL` 由 `3000` 调整为 `10000`（10 秒）。
6. 将 `src/claude-skills/provider.ts` 的 `discoverRoot()` 改为有界并发读取技能文件，保持顺序确定性与异常隔离。

## Technical Context

**Language/Version**: TypeScript 5 / ES2024，Node.js >= 20，React 19（宿主提供）

**Primary Dependencies**: `@deepseek-ai/cordis`、`@deepseek-ai/dsh-client-ui-slots`、`@deepseek-ai/dsh-client-ui-primitives`、`tsdown`、`vitest`、`@biomejs/biome`

**Storage**: 浏览器 `localStorage`（沿用宿主 `dsh.sidebar-files.workspace-search.v1` 与插件 `dsh.practical-tools.sft.manual-hidden-off.v1`）

**Testing**: Vitest 单元测试（`pnpm test:code`）与构建产物回归测试（`pnpm test:dist`），以及独立隔离的 DSH Web 实机验证

**Target Platform**: DSH Desktop / Web（Windows / macOS / Linux，浏览器端运行于 Chromium）

**Project Type**: DSH 插件组合包（多入口 ESM 宿主模块 + 浏览器主入口与按需分包）

**Performance Goals**: 启用「性能优化」行后右侧栏开关无过渡动画重排；文件树展开 0 额外 `@` DOM 注入；聊天流式输出不触发右侧栏文件工具观察器；状态轮询降至 10 秒/次；多技能冷扫描并发提速

**Constraints**: 遵循宪章原则 I~VI；禁止使用未锁定或仓库外依赖；不触碰用户本地正在运行的 Desktop 进程与配置

**Scale/Scope**: 涉及 `cordis.patch.yml`、`package.json`、`tsdown.config.ts`、新增 `perf-optimization` 行（宿主 + 前端分包 + `rows/` 元数据）、`status.ts`、`hover-mention.ts`、`hidden-files.ts`、`editable-document.tsx`、`claude-skills/provider.ts`、对应文档与单测

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. 宿主依赖版本**：不新增、不修改任何 `@deepseek-ai/*` 依赖版本，保持完全一致。通过。
- **II. 测试同步**：每个改动模块同步新增或更新 `tests/` 单测，且 `package-pack` / `cordis-patch` 回归覆盖新增 `perf-optimization` 行及其 `dist`/`rows` 进包清单。通过。
- **III. 文档结构**：同步更新 `README.md`、`docs/how-it-works.md`、`docs/development.md`、`docs/known-risks.md`、`AGENTS.md`、`CHANGELOG.md` 与 `rows/perf-optimization/` 元数据，保持每条技术信息单一归属。通过。
- **IV. 质量门禁**：实施完成前执行 `pnpm format && pnpm check` 并全绿。通过。
- **V. 公开引用**：全部提交文件仅使用公网 URL 与仓库内相对路径，无本机绝对路径或敏感信息。通过。
- **VI. 前端 UI 风格**：纯 CSS 伪元素 `@` 样式全部使用宿主 `--dsw-*` 主题令牌，与 DSH 原生明暗主题保持一致；无新增独立 UI 组件偏离。通过。

## Project Structure

### Documentation (this feature)

```text
specs/062-perf-optimization-row/
├── spec.md
├── plan.md
├── research.md
├── quickstart.md
├── tasks.md
└── checklists/
    └── requirements.md
```

### Source Code (repository root)

```text
cordis.patch.yml
package.json
tsdown.config.ts
rows/
└── perf-optimization/
    ├── icon.svg
    └── locale/
        ├── en.json
        └── zh.json
src/
├── rows.ts
├── row-status.ts
├── perf-optimization/
│   └── index.ts
├── claude-skills/
│   └── provider.ts
└── client/
    ├── perf-optimization.ts
    ├── status.ts
    └── sidebar-file-tools/
        ├── editable-document.tsx
        ├── hidden-files.ts
        ├── hover-mention.ts
        └── index.tsx
tests/
├── claude-skills.test.ts
├── client-perf-optimization.test.ts
├── client-sidebar-file-tools.test.ts
├── client-sidebar-hover-mention.test.ts
├── client-status.test.ts
├── cordis-patch.test.ts
├── package-pack.test.ts
└── row-status.test.ts
```

**Structure Decision**: 沿用仓库现有「根行 + 独立功能行 + 客户端按需分包」结构，为 `perf-optimization` 补齐 `src/perf-optimization/index.ts`、`src/client/perf-optimization.ts` 与 `rows/perf-optimization/`；文件能力增强继续保持模块独立，不引入合并观察器抽象。

## Complexity Tracking

无宪章偏离项。
