# Data Model: 功能行状态与性能优化样式生命周期

## 1. 功能行标识与状态映射

### `ROW_IDS` / `RowName` (`src/rows.ts`)

| `RowName` | `ROW_IDS` (`cordis.patch.yml` id) | 宿主入口 (`dist/*.mjs`) | 前端按需分包 (`dist/client.*.js`) |
| --- | --- | --- | --- |
| `officialFeatures` | `official-features` | `official-features.mjs` | `client.official-features.js` |
| `agentOptimization` | `agent-optimization` | `agent-optimization.mjs` | `client.agent-optimization.js` |
| `sidebarFileTools` | `sidebar-file-tools` | `sidebar-file-tools.mjs` | `client.sidebar-file-tools.js` |
| `perfOptimization` | `perf-optimization` | `perf-optimization.mjs` | `client.perf-optimization.js` |
| `claudeSkills` | `claude-skills` | `claude-skills.mjs` | 无 |
| `restart` | `restart-button` | `restart.mjs` | `client.restart.js` |
| `sweeper` | `session-sweeper` | `sweeper.mjs` | `client.sweeper.js` |
| `reasoningReset` | `reasoning-reset` | `reasoning-reset.mjs` | 无 |

- **变更约束**：移除 `mobile`（`mobile-touch-ui`）后，后端 `RowStatus` 保留以上 8 个键，前端 `ChunkKey` 保留其中 6 个拥有前端分包的键。
- **状态取值**：`true`（启用且 `fiber.state === 2`）、`false`（禁用、未激活或缺失）、`null`（宿主 `loader` 不可用）。

## 2. 性能优化样式注入 (`src/client/perf-optimization.ts`)

| 规则组 | 目标宿主元素 | 禁用属性 | 生效场景 |
| --- | --- | --- | --- |
| 三栏轨道与手柄 | `div:has(> [data-rightbar-col])[data-animating]` 及其 `> [data-side]` | `transition: none !important` | 展开/收起左右侧栏时主网格列宽与拖拽手柄位置 |
| 窄屏抽屉与遮罩 | `div:has(> [data-rightbar-col])[data-sidebar-drawer]` 下 `> [data-sidebar-mask]` 与 `> div:has([data-sidebar-toggle])` | `transition: none !important` | 窄屏抽屉打开/关闭与遮罩透明度 |
| 左侧边栏根与收起渐隐 | `[data-sidebar-animating]`、`div:has(> [data-rightbar-col]) > div:has([data-sidebar-toggle]) [class*="fading"] > *` | `transition: none !important` | 左侧边栏宽度过渡与收起阶段内容渐隐 |
| 左侧边栏展开渐显与窄轨动画 | `div:has(> [data-rightbar-col]) > div:has([data-sidebar-toggle])` 下 `[class*="wide"]` 与 `[class*="railIn"] *` | `animation: none !important` | 左侧边栏展开时 `wide-in` 渐显与收起时窄轨切入 |
| 右侧边栏停靠滑动 | `[data-sidebar-right-panel] :is([data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider])` | `transition: none !important` | 右侧边栏打开/关闭时停靠面板滑入滑出 |

### 生命周期状态迁移

1. **未启用 (`rows.perfOptimization === false`)**：`<style id="dsh-perf-optimization-style">` 不存在，侧边栏保留宿主默认动画。
2. **启用 (`rows.perfOptimization === true`)**：通过 `ctx.effect` 创建并挂载 `<style id="dsh-perf-optimization-style">`，写入 `PERF_OPTIMIZATION_CSS`；同时对 `sidebarRightTabs` 的 `terminal` 定义写入 `keepMounted: true`。
3. **停用或卸载**：`fiber.dispose()` 触发 effect 清理，移除 `<style id="dsh-perf-optimization-style">` 并还原 `terminal` 定义的原属性描述符。
