# Research: 移除 mobile-touch-ui 功能行并在性能优化中关闭侧边栏打开渐变

## Repository Findings

- **当前 `mobile-touch-ui` 行分布与引用**：
  - `cordis.patch.yml`：声明 `- id: mobile-touch-ui`（`name: dsh-plugin-practical-tool-bundle/mobile`）。
  - `src/mobile/index.ts` 与 `assets/mobile.css`：注册 `GET /api/dsh-practical-tools/mobile.css` 路由并替换 `__DRAWER_WIDTH__` 占位符。
  - `src/client/mobile.ts`：向 `<html data-dsh-mobile-css>` 注入 `<link>` 或 `<style>`，并由 `src/client/status.ts` 按状态路由 `rows.mobile` 动态加载 `client.mobile.js`。
  - `src/rows.ts` 与 `src/row-status.ts`：包含 `MOBILE_CSS_PATH`、`ROW_IDS.mobile`、`RowName` 中的 `'mobile'` 与 `readRowStatus` 的 `mobile` 字段。
  - `package.json`、`tsdown.config.ts` 与 `rows/mobile/`：包含 `./mobile`、`./mobile/locale/*.json`、`./mobile/icon` 导出、`keywords` 中的 `"mobile"`、`CLIENT_CHUNKS` 中的 `client.mobile.js`、`HOST_ENTRIES` 中的 `mobile` 与对应行元数据及图标。
  - `tests/`：`tests/mobile.test.ts`、`tests/row-status.test.ts`、`tests/status-route.test.ts`、`tests/client-status.test.ts`、`tests/client-chunk-loader.test.ts` 与 `tests/package-pack.test.ts` 引用 `mobile` 或 `assets/mobile.css`。
  - `README.md`、`AGENTS.md`、`docs/how-it-works.md`、`docs/development.md`、`docs/known-risks.md` 与 `.dsh/skills/real-device-test/`（`SKILL.md`、`cases.md`、`pitfalls.md`、`scripts/run-test.mjs`、`scripts/browser-test.mjs`）包含对 `mobile-touch-ui`、`/mobile.css`、`assets/mobile.css` 及 `rows.mobile` 的描述或断言。

- **当前 `perf-optimization` 实现（`src/client/perf-optimization.ts`）**：
  - 向 `<head>` 注入 `<style id="dsh-perf-optimization-style">`，仅包含 `div:has(> [data-rightbar-col])[data-animating] { transition: none !important; }`，用于关闭三栏主框架的 `grid-template-columns` 过渡动画。
  - 通过 `retainTerminalTabs` 为宿主 `sidebarRightTabs` 的 `terminal` 定义写入 `keepMounted: true`，停用时恢复原属性描述符与移除样式标签。

- **DSH `0.4.0-alpha.1` 侧边栏打开与收起动画机制**（核对宿主 `@deepseek-ai/dsh-client-ui-layout`、`@deepseek-ai/dsh-client-ui-sidebar`、`@deepseek-ai/dsh-client-ui-workspace` 与 `@deepseek-ai/dsh-client-ui-sidebar-right`）：
  - `AppFrame`（`div:has(> [data-rightbar-col])`）：
    - `[data-animating]` 控制 `grid-template-columns` 过渡，拖拽手柄 `[data-side]` 在 `[data-animating]` 下也有 `left` 过渡。
    - 窄屏抽屉模式 `[data-sidebar-drawer]` 下，侧栏列 `.sidebarCol` 使用 `transform` 与 `visibility` 过渡，遮罩 `[data-sidebar-mask]` 使用 `opacity` 过渡。
  - `SidebarRoot` 与 `WorkspaceBrowser`（位于 `div:has(> [data-rightbar-col]) > div:has([data-sidebar-toggle])` 内）：
    - 展开时，带 CSS Module `wide` 类的内容节点（品牌区、新建会话文字、面板标题、工作区标题与列表主体）执行 `@keyframes wide-in { from { opacity: 0; } }`（200ms 透明度渐变进入）。
    - 展开与收起期间，根容器 `[data-sidebar-animating]` 执行 `width` 过渡；收起阶段带 `fading` 类的容器子节点执行 `opacity` 150ms 渐隐，随后切到 `railIn` 播放 150ms 位移与透明度动画。
  - `SidebarRight`（`[data-sidebar-right-panel]`）：
    - `[data-dockkit-host="dock"]`、`[data-dockkit-empty]` 与 `[data-dockkit-divider]` 在展开与收起时执行 `transform` 与 `visibility` 过渡动画。

- **项目宪章与测试约束（`.specify/constitution.md`）**：
  - 原则 II：单元测试仅覆盖纯函数输入输出与边界，`package-pack` 与 `dependency-versions`；禁止测试 CSS 源码字面值、静态文案、假 DOM 与自指断言；涉及前端 UI 与宿主装载的变更须通过隔离实机测试验证。
  - 原则 III：用户可见行为与文件结构变化须同步更新 `README.md`、`rows/`、`docs/` 与 `AGENTS.md`。
  - 原则 IV：交付前须通过 `pnpm format && pnpm run full-check`。

## Technical Decisions

### Decision 1: 彻底移除 `mobile-touch-ui` 行与全部附属资产

- **Decision**:
  - 从 `cordis.patch.yml` 删除 `mobile-touch-ui` 行声明；从 `package.json` 删除 `./mobile`、`./mobile/locale/*.json`、`./mobile/icon` 导出与 `keywords` 中的 `"mobile"`；从 `tsdown.config.ts` 删除 `client.mobile.js` 分包与 `mobile` 宿主入口。
  - 删除 `src/mobile/`、`src/client/mobile.ts`、`assets/mobile.css`、`rows/mobile/` 与 `tests/mobile.test.ts`。
  - 从 `src/rows.ts`、`src/row-status.ts` 与 `src/client/status.ts` 移除 `MOBILE_CSS_PATH`、`ROW_IDS.mobile`、`mobile` 状态键与按需加载项；同步清理 `tests/` 中的 `mobile` 引用。
- **Rationale**: 满足用户彻底删除 `mobile-touch-ui` 行的要求，确保构建产物清单（`expectedBuildProducts`）、打包边界测试（`package-pack.test.ts`）与状态路由前后端契约一致，且在 DSH `0.4.0-alpha.1` 原生响应式布局下无残留死代码。
- **Alternatives considered**: 仅从 `cordis.patch.yml` 禁用或保留空路由；会留下无用构建产物、冗余路由与失效资产，不符合「删掉这一行」要求。

### Decision 2: 在 `perf-optimization` 单份样式表内关闭左右侧边栏开关渐变与过渡

- **Decision**:
  - 在 `src/client/perf-optimization.ts` 的 `PERF_OPTIMIZATION_CSS` 中保留既有 `div:has(> [data-rightbar-col])[data-animating] { transition: none !important; }`，并补充以下规则：
    1. 宿主三栏拖拽手柄与窄屏抽屉：`div:has(> [data-rightbar-col])[data-animating] > [data-side]`、`div:has(> [data-rightbar-col])[data-sidebar-drawer] > [data-sidebar-mask]`、`div:has(> [data-rightbar-col])[data-sidebar-drawer] > div:has([data-sidebar-toggle])` 设置 `transition: none !important;`。
    2. 左侧边栏宽度、展开渐显与收起过渡：`[data-sidebar-animating]`、`div:has(> [data-rightbar-col]) > div:has([data-sidebar-toggle]) [class*="fading"] > *` 设置 `transition: none !important;`；`div:has(> [data-rightbar-col]) > div:has([data-sidebar-toggle]) [class*="wide"]` 与 `div:has(> [data-rightbar-col]) > div:has([data-sidebar-toggle]) [class*="railIn"] *` 设置 `animation: none !important;`。
    3. 右侧边栏停靠面板滑入滑出：`[data-sidebar-right-panel] :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider])` 设置 `transition: none !important;`。
- **Rationale**: 结合宿主 `AppFrame`、`SidebarRoot`、`WorkspaceBrowser` 与 `SidebarRight` 的稳定属性和局部类名片段精准关闭侧边栏展开/收起时的渐显（`wide-in`）、宽度、抽屉位移、遮罩透明度及右侧停靠滑动动画，同时保留按钮悬停色与滚动条交互，且停用「性能优化」行时随 `<style id="dsh-perf-optimization-style">` 移除即刻恢复宿主默认动画。
- **Alternatives considered**: 使用全局 `* { transition: none !important; animation: none !important; }`；会误杀气泡提示、加载骨架、按钮悬停反馈与终端光标闪烁，作用域过宽。

### Decision 3: 测试边界与实机验证策略

- **Decision**:
  - 依据 `.specify/constitution.md` 原则 II，纯 Node 单元测试仅覆盖 `readRowStatus`、`GET /status`、`startRowWatch`、`loadClientChunk`、`retainTerminalTabs` 与 `package-pack` 等纯逻辑与打包边界；不编写 CSS 字面值或假 DOM 断言。
  - 在 `.dsh/skills/real-device-test/scripts/` 中移除原 `mobile` 行与手机断点检查，新增 `mobile-touch-ui` 未装载、`/mobile.css` 404 以及「性能优化」关闭左右侧边栏渐显/过渡计算样式与停用恢复的隔离实机验证用例。
- **Rationale**: 既严格遵守宪章测试规范，又通过真实 `@deepseek-ai/dsh@0.4.0-alpha.1` 宿主浏览器端到端证明侧边栏无渐变效果与插件启停清理正确性。
- **Alternatives considered**: 仅靠单测覆盖或保留失效 `mobile` 实机脚本；会导致 `real-device-test` 失败或缺乏真实浏览器 CSS 计算样式验证。
