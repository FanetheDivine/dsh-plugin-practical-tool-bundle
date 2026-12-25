# Data Model: 合并功能行并调整行顺序

## 1. ExperienceOptimizationConfig

「体验优化」行 `experience-optimization` 的宿主配置对象，所有字段标记为 `volatile` 且默认开启。

| 字段 | 类型 | 默认值 | 控制范围 |
| --- | --- | --- | --- |
| `sidebarFileTools` | `boolean` | `true` | 侧栏文件读写/操作路由、Windows 终端 UTF-8 桥接、前端 `client.sidebar-file-tools.js` |
| `keepTerminalMounted` | `boolean` | `true` | 前端终端标签页 `keepMounted` 补丁（`installKeepTerminalMounted`） |
| `disableTransitions` | `boolean` | `true` | 前端侧栏动画禁用样式 `<style id="dsh-perf-optimization-style">`（`installDisableTransitions`） |
| `claudeSkills` | `boolean` | `true` | 后端 `.claude/skills` 技能 provider 与目录监听 |
| `reasoningReset` | `boolean` | `true` | 后端历史推理块错误重试监听与消息投影 |

**校验与规范化规则**：
- 支持直接布尔值与宿主 `Volatile<boolean>` 对象（通过 `.get()` 解包，异常视为 `undefined`）。
- 仅明确的 `false` 关闭对应能力；`undefined`、非布尔值或非对象配置回落 `true`。

## 2. WidgetsConfig

「小工具」行 `widgets` 的宿主配置对象，所有字段标记为 `volatile` 且默认开启。

| 字段 | 类型 | 默认值 | 控制范围 |
| --- | --- | --- | --- |
| `restart` | `boolean` | `true` | 后端 `GET /restart/info`、`POST /restart` 与前端 `client.restart.js` |
| `sweeper` | `boolean` | `true` | 后端 `POST /sweep` 与前端 `client.sweeper.js` |

**校验与规范化规则**：
- 同上，仅明确 `false` 关闭对应能力，其余回落 `true`。

## 3. RowStatus（`GET /api/dsh-practical-tools/status` 响应 `rows`）

所有字段取值为 `boolean | null`。当宿主 `loader` 缺失时全部为 `null`。

| 键名 | 所属行 id | 判定条件 | 关联前端分包 / 用途 |
| --- | --- | --- | --- |
| `officialFeatures` | `official-features` | 行 ACTIVE | `client.official-features.js` |
| `agentOptimization` | `agent-optimization` | 行 ACTIVE | `client.agent-optimization.js` |
| `experienceOptimization` | `experience-optimization` | 行 ACTIVE | `client.experience-optimization.js` |
| `widgets` | `widgets` | 行 ACTIVE | `client.widgets.js` |
| `sidebarFileTools` | `experience-optimization` | 行 ACTIVE 且 `config.sidebarFileTools` | `client.sidebar-file-tools.js` |
| `keepTerminalMounted` | `experience-optimization` | 行 ACTIVE 且 `config.keepTerminalMounted` | `client.perf-optimization.js` (`installKeepTerminalMounted`) |
| `disableTransitions` | `experience-optimization` | 行 ACTIVE 且 `config.disableTransitions` | `client.perf-optimization.js` (`installDisableTransitions`) |
| `claudeSkills` | `experience-optimization` | 行 ACTIVE 且 `config.claudeSkills` | 后端能力状态快照 |
| `reasoningReset` | `experience-optimization` | 行 ACTIVE 且 `config.reasoningReset` | 后端能力状态快照 |
| `restart` | `widgets` | 行 ACTIVE 且 `config.restart` | `client.restart.js` |
| `sweeper` | `widgets` | 行 ACTIVE 且 `config.sweeper` | `client.sweeper.js` |

## 4. 状态转换与热更新链路

1. **保存触发**：用户在配置面板拨动开关并点击保存 → `form.mutate(ops, snapshot.revision)` 提交差异 `set` 操作到宿主 profile。
2. **后端热切换**：宿主 `Entry.update` 执行 `_commitVolatile`，原地更新 `fiber.effectiveConfig` 中的 `Volatile` 引用并触发 `loader/volatile-update` → 合并行 `enqueue()` 串行比较当前挂载表与新配置，仅释放关闭项子插件并挂载新开启项子插件。
3. **前端即时同步**：`form.mutate` 返回 `true` 后，面板派发 `window` 自定义事件 `dsh-practical-tools:refresh-status` → `startRowWatch` 立即调用 `GET /api/dsh-practical-tools/status` → `reconcile` 对变为 `false` 的 `ChunkKey` 调用 `fiber.dispose()`，对变为 `true` 的 `ChunkKey` 按需拉取并挂载分包。
4. **整行停用 / 启用**：用户在 Plugins 页关闭整行开关 → 宿主卸载整行 fiber（连同全部子插件），`readRowStatus` 返回整行及全部子能力为 `false` → 前端卸载配置面板与全部对应子分包；重新启用整行时按 profile 持久化配置恢复。
