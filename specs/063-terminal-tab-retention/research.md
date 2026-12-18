# Research: 终端标签页保持挂载与快速切换

## 结论

右侧栏终端标签页切换慢且每次重新连接，原因是宿主注册 `terminal` 标签页类型时未声明 `keepMounted`。切换标签页会卸载终端正文，销毁 xterm 实例并断开连接；切回时重新挂载 xterm、重建 Gateway 流并从宿主重新拉取完整屏幕快照。插件在现有「性能优化」行启用时给宿主的 `terminal` 标签页定义补上 `keepMounted: true`，停用该行时恢复原定义即可消除重连。

## 宿主机制

- 宿主 `@deepseek-ai/dsh-client-ui-sidebar-terminal` 在客户端注册终端标签页类型（`src/client/index.ts`）：
  - `id` 为 `@deepseek-ai/dsh-client-ui-sidebar-terminal`，`kind` 为 `terminal`，`multiple: true`，`priority: 'builtin'`。
  - 定义包含 `title` 与 `guide`，没有 `keepMounted`。
- 宿主 `@deepseek-ai/dsh-client-ui-sidebar-right` 与 `@deepseek-ai/dsh-client-ui-dockkit` 的挂载规则：
  - `SidebarRightTabDefinition.keepMounted` 为真时，`TabSlot` 调用 `retainTab` 持有会话视图，`TabLayout` 在标签页首次可见后保留其正文。
  - 未声明 `keepMounted` 的标签页在隐藏时卸载正文，切回时重新挂载。
  - 宿主文档说明 `keepMounted: true` 覆盖切标签页、切会话、收起侧栏与停靠切换。
- 终端正文挂载与卸载（`src/client/terminal.tsx`）：
  - 挂载时 `useEffect(() => model.mount(), [model])` 建立终端模型与连接。
  - 卸载时 `xterm.dispose()` 销毁模拟器，`model.mount()` 的清理函数调用 `detach()` 释放输出流并停止输入。
  - 再次挂载时 `new Terminal(...).open(...)` 重建模拟器，`model.mount()` 进入 `connect()`：状态变为 `connecting`、清空渲染帧、重新打开 Gateway 流、等待窗口持有确认、附加到宿主终端并接收完整屏幕快照。
- 宿主版本核对：
  - `@deepseek-ai/dsh@0.3.0-rc.2`（仓库锁定版本）与 `@deepseek-ai/dsh@0.2.2-rc.5`（本机全局版本）的 `dsh-web-app` 均常驻加载 `ui-sidebar-terminal`。
  - 两个版本的 `SidebarRightTabRegistry` 都提供 `get(kind)`、`entries()`、`subscribe(listener)`，注册的定义是普通对象字面量。
  - 两个版本的 `SidebarRight` 与 `Dockkit` 都按定义上的 `keepMounted === true` 保留正文并调用 `retainTab`。

## 方案比较

| 方案 | 做法 | 结论 |
| --- | --- | --- |
| A. 补齐 `keepMounted` | 在「性能优化」前端分包注入 `sidebarRightTabs`，订阅注册表变化，为当前及后续注册的 `terminal` 定义写入 `keepMounted: true`，停用时恢复原属性描述符 | 采用：改动最小，沿用宿主既有保留机制，覆盖全部隐藏场景 |
| B. 注册 extension 接管 `terminal` kind | 以 `extension` 优先级注册同名 kind，并自己提交正文与标题槽位 | 不采用：需要重写宿主终端正文与标题组件，且会复制宿主终端包逻辑 |
| C. 修改宿主包 | 直接改宿主 `dsh-client-ui-sidebar-terminal` 注册代码 | 不采用：插件不能修改宿主安装目录，宿主升级会覆盖 |
| D. 仅拦截重连 | 在终端模型层跳过断开连接 | 不采用：卸载仍会销毁 xterm 并重建挂载，无法解决切换卡顿 |

## 实现可行性

- 宿主的终端类型定义在 `register` 后被注册表原样保存，`get('terminal')` 返回同一对象引用；`SidebarRight` 每次渲染读取 `definition.keepMounted`。
- 插件客户端已有向可选服务注入的成熟模式：`ctx.inject(['sidebarRightTabs' as never], (subCtx) => ...)`，并在 `ctx.effect` 返回值中清理。
- 写入时机分三类：
  - 插件启用时终端类型已注册：立即写入。
  - 终端客户端插件晚于本插件注册：通过 `subscribe` 感知并在注册后写入。
  - 宿主热重载终端插件：旧定义卸载、新定义注册后重新写入。
- 清理时机：停用「性能优化」行或卸载本插件时，解除订阅并按原属性描述符恢复定义；终端已关闭的标签页仍由宿主关闭处理器清理进程，行为不变。
- 宿主若已自行将 `keepMounted` 设为 `true`，插件保持原值并在停用时原样恢复。
- 属性不可配置、对象冻结或注册表接口缺失时，插件跳过写入并输出警告日志。

## 风险

- 依赖宿主 `terminal` kind 名称、`sidebarRightTabs.get` 与 `subscribe` 接口以及定义对象可扩展；宿主改名、冻结或调整保留机制时需要同步核对。
- 写入定义属性不会触发宿主的 `subscribe` 通知；切换标签页或会话本身会触发侧边栏重渲染，因此下一次切换即生效。插件启用时处于隐藏状态的终端标签页不会被主动重挂载。
- 每个访问过的终端在关闭前保留一个 xterm 实例与一条输出流，占用内存并持续接收输出；停用「性能优化」行可立即回退。宿主默认每会话最多 8 个终端。
- 隐藏终端仍会处理输出帧并写入 xterm，切换回来即可看到最新屏幕；这比每次切换重建模拟器和重放快照的开销低。

## 验证方式

- 单元测试：使用假 `sidebarRightTabs` 注册表覆盖写入、晚注册补写、停用恢复、宿主已启用保持原值、冻结定义与接口缺失跳过和日志。
- 实机测试：在隔离 DSH 实例打开两个终端标签页，在两者与其他标签页之间切换，确认无 `正在连接` 状态且切回即显示；停用「性能优化」行后确认恢复宿主重连行为。
