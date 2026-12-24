# Feature Specification: 移除 mobile-touch-ui 功能行并在性能优化中关闭侧边栏打开渐变

**Feature Branch**: `feat/101-remove-touch-ui-sidebar-perf`

**Created**: 2026-12-24

**Status**: Draft

**Input**: User description: "mobile-touch-ui 这一行删掉；侧边栏打开的渐变也关掉 放”性能优化“里面"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 移除 mobile-touch-ui 功能行与相关资产 (Priority: P1)

用户升级并使用本插件包时，Plugins 列表、状态路由与打包产物不再包含 `mobile-touch-ui`（手机大按钮）功能行及其后端样式表路由、前端挂载分包、静态样式表和元数据资产，所有剩余功能行正常启用与运行。

**Why this priority**: 删除独立功能行直接改变插件公开导出、行状态接口与路由契约，是其余模块与打包检查保持一致的基础。

**Independent Test**: 可通过运行单元与打包测试验证行清单、状态路由与 tarball 导出中已清除 `mobile-touch-ui`，并通过隔离 DSH 实机验证 loader 与 `/status` 不再出现该行且 `/api/dsh-practical-tools/mobile.css` 返回 404。

**Acceptance Scenarios**:

1. **Given** 宿主 loader 正在运行本插件全部声明行，**When** 读取插件行状态汇总逻辑，**Then** `[Unit: Function I/O]` 返回的行状态对象包含全部保留功能行，不包含 `mobile` 键且状态路由不依赖 `mobile-touch-ui`。
2. **Given** 插件已构建并打包为 npm tarball，**When** 检查导出清单与进包文件列表，**Then** `[Unit: Function I/O]` 不存在 `./mobile` 相关导出、`dist/mobile.mjs`、`dist/client.mobile.js`、`assets/mobile.css` 与 `rows/mobile/`。
3. **Given** 在隔离真实 DSH 宿主装载本插件，**When** 查询 loader 条目、请求 `/api/dsh-practical-tools/status` 与 `/api/dsh-practical-tools/mobile.css`，**Then** `[Real-Device: DSH]` loader 中不存在 `mobile-touch-ui`，`/status` 仅返回保留行的布尔状态，`/mobile.css` 返回 HTTP 404，且 `<html>` 不存在 `data-dsh-mobile-css` 属性。

---

### User Story 2 - 在「性能优化」中关闭侧边栏打开的渐变与过渡动画 (Priority: P2)

用户启用「性能优化」功能行后，展开或收起宿主左侧边栏（含宽屏模式与窄屏抽屉模式）及右侧边栏时，均立即显示或隐藏目标布局与内容，不再出现内容透明度渐显（fade-in）渐变、宽度过渡或滑入滑出动画；停用「性能优化」行后，宿主原有的侧边栏过渡与渐变动画立即恢复。

**Why this priority**: 在现有「性能优化」行已禁用的三栏宽度过渡基础上补全侧边栏渐变与内容渐显抑制，可消除侧边栏切换时的视觉延迟与重绘闪烁。

**Independent Test**: 启用「性能优化」行后，在真实 DSH 宿主中反复展开与收起左侧边栏与右侧边栏，确认切换过程无透明度渐显与尺寸/位移动画；停用该行后确认原有动画恢复。

**Acceptance Scenarios**:

1. **Given** 宿主中「性能优化」功能行处于启用状态，**When** 在桌面宽屏模式下展开或收起左侧边栏，**Then** `[Real-Device: DSH]` 侧栏容器、拖拽手柄及展开后出现的 `wide` 内容节点（标题、按钮标签、工作区列表）无宽度过渡与 `wide-in` 透明度渐显动画，立即呈现目标状态。
2. **Given** 宿主处于窄屏抽屉模式且「性能优化」处于启用状态，**When** 打开或关闭左侧抽屉边栏，**Then** `[Real-Device: DSH]` 抽屉列位移与背景遮罩透明度均无过渡动画，立即展开或收起。
3. **Given** 宿主中「性能优化」功能行处于启用状态，**When** 展开或收起右侧边栏，**Then** `[Real-Device: DSH]` 三栏轨道、拖拽手柄与右侧停靠面板均无滑入滑出或宽度过渡动画，同时终端标签页保持挂载能力继续生效。
4. **Given** 用户在 Plugins 面板停用「性能优化」功能行，**When** 状态轮询同步并卸载性能优化前端模块，**Then** `[Real-Device: DSH]` 注入的样式元素被移除，侧边栏展开与收起的过渡与渐显动画恢复宿主默认行为。

---

### Edge Cases

- 在「性能优化」启用期间，侧边栏内按钮悬停背景色、滚动条交互延迟等非侧边栏开关渐变的行为保持正常，不受影响。
- 页面上已有已打开或处于动画中间态的侧边栏时启用或停用「性能优化」，样式注入与移除即时生效且不产生控制台报错。
- 删除 `mobile-touch-ui` 后，用户既有 profile 若仍残留旧的 `mobile-touch-ui` 禁用覆写，不影响本包其余功能行的状态判定与装载。
- 实机测试脚本与测试套件中不再依赖已删除的 `mobile-touch-ui` 路由与手机断点放大断言。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 插件 MUST 从 `cordis.patch.yml`、`package.json`（`exports` 与 `keywords`）、`tsdown.config.ts`、`src/rows.ts`、`src/row-status.ts` 与 `src/client/status.ts` 中完全移除 `mobile-touch-ui` 功能行声明、路由常量、状态字段与按需分包入口。
- **FR-002**: 仓库 MUST 删除 `mobile-touch-ui` 专属源码、静态资源与元数据目录：`src/mobile/`、`src/client/mobile.ts`、`assets/mobile.css`、`rows/mobile/` 与 `tests/mobile.test.ts`。
- **FR-003**: `perf-optimization` 前端模块（`src/client/perf-optimization.ts`）MUST 在启用时通过注入样式一并关闭侧边栏打开与切换时的渐变及过渡动画，覆盖以下范围：
  - 左侧边栏展开时内部宽布局内容的透明度渐显动画（`wide` 节点 `animation`）；
  - 左侧边栏与三栏容器在切换期间的宽度、透明度及窄屏抽屉位移/遮罩过渡（`[data-animating]`、`[data-sidebar-animating]`、抽屉列与遮罩、`[data-side]` 手柄、收起渐隐与窄轨切入动画）；
  - 右侧边栏面板及其停靠区域的展开与收起滑入滑出过渡（`[data-sidebar-right-panel]` 内停靠节点 `transition`）。
- **FR-004**: `perf-optimization` 前端模块在停用或插件卸载时 MUST 移除所注入的样式元素并还原终端标签页 `keepMounted` 修改，使侧边栏渐变与过渡恢复宿主默认表现。
- **FR-005**: 「性能优化」行的中英文元数据（`rows/perf-optimization/locale/{zh,en}.json`）以及用户/开发者文档（`README.md`、`AGENTS.md`、`docs/how-it-works.md`、`docs/development.md`、`docs/known-risks.md`）MUST 同步更新，移除已删除行的描述并准确反映侧边栏渐变关闭能力。
- **FR-006**: 测试套件（`tests/row-status.test.ts`、`tests/status-route.test.ts`、`tests/client-status.test.ts`、`tests/client-chunk-loader.test.ts`、`tests/package-pack.test.ts`）与隔离实机测试资产（`.dsh/skills/real-device-test/`）MUST 同步更新以移除对 `mobile-touch-ui` 的引用，并覆盖侧边栏无渐变开关的实机验证。

### Key Entities *(include if feature involves data)*

- **功能行状态映射 (`RowStatus` / `ChunkKey`)**: 聚合状态路由与客户端分包加载器共用的行键集合，移除 `mobile` 后仅保留 8 个功能行（客户端按需分包为 6 个主功能行对应的分包键，加上无独立前端分包的 `claudeSkills` 与 `reasoningReset`）。
- **性能优化样式规则 (`PERF_OPTIMIZATION_CSS`)**: 由 `perf-optimization` 前端分包动态注入与卸载的 `<style>` 内容，基于宿主稳定属性与布局结构选择器关闭左右侧边栏开关时的渐变与过渡动画。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `pnpm format && pnpm run full-check` 以退出码 `0` 通过，类型检查、lint、源码单元测试、全量构建与产物打包测试无报错。
- **SC-002**: 打包产物与 `npm pack --dry-run` 列表不包含 `mobile` 相关入口、分包、`assets/mobile.css` 或 `rows/mobile/`。
- **SC-003**: 在隔离真实 `@deepseek-ai/dsh@0.4.0-alpha.1` 宿主上，实机测试通过：`mobile-touch-ui` 不在 loader 中出现，`/api/dsh-practical-tools/mobile.css` 返回 404，启用「性能优化」后左右侧边栏展开/收起相关样式计算值的 `transitionDuration` 与 `animationName` 均为无动效状态（`0s` / `none`），停用后恢复宿主原有过渡，且全流程控制台报错数为 `0`。

## Assumptions

- 「侧边栏打开的渐变」同时涵盖用户点击展开左侧边栏时的内容透明度渐显（`wide-in`）、侧栏宽度/抽屉位移/遮罩透明度过渡以及右侧边栏停靠滑动过渡，统一由 `perf-optimization` 的单份样式表管理，不单独新增行内开关配置项。
- 宿主布局结构基于当前锁定的 `@deepseek-ai/dsh@0.4.0-alpha.1`，若后续宿主升级更改相关属性或类名约定，需同步核对并记录在 `docs/known-risks.md`。
