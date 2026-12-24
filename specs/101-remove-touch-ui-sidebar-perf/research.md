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
