# Research: 性能优化行与前端性能治理

## 1. 右侧栏过渡动画禁用选择器

- **Decision**: 使用稳定属性选择器 `div:has(> [data-rightbar-col])[data-animating] { transition: none !important; }` 注入 `<style id="dsh-perf-optimization-style">`。
- **Rationale**: 宿主 `@deepseek-ai/dsh-client-ui-layout` 的三栏容器类名带构建哈希，而 `[data-animating]` 与子轨道 `[data-rightbar-col]` 为稳定语义属性；限定 `:has(> [data-rightbar-col])` 仅命中含右侧栏轨道的布局容器，不影响弹窗或按钮等其他动画。
- **Alternatives Considered**: 匹配编译后哈希类名（随宿主升级即失效）；全局禁用所有 `[data-animating]` 过渡（波及范围过宽）。

## 2. 纯 CSS 伪元素 `@` 挂载位置与选择器

- **Decision**: 挂在宿主 `FileTree` 每行内置的尾部空 `.accessory` 容器（`li[data-files-entry="file"|"directory"][data-files-path] > div:not([data-dsh-sft-inline-host]) > div:last-child`）的 `::after` 伪元素上。
- **Rationale**:
  - 宿主文件树为每条文件与目录行始终渲染 `<div class="accessory">`，且它是 `<button class="action">` 的兄弟节点，点击时 `event.target` 直接落在 `.accessory` 上，天然与行主按钮隔离、无需坐标计算。
  - CSS `:empty` 忽略伪元素，且宿主对空 `.accessory` 及空局部槽位容器设置了 `display: none`，因此需在行 `:hover` 时通过高优先级选择器覆写 `display: flex` 并渲染 `::after { content: '@'; }`。
  - 排除 `data-files-entry="other"`、状态提示行与 `data-dsh-sft-inline-host` 重命名行，避免误显示与误点击。
- **Alternatives Considered**: 挂在 `.action::after`（无法区分点击文件名与点击 `@`，需脆弱的坐标推算）；悬停懒挂载单 `<button>`（保留供后续若需 tooltip/悬停禁用态时切回）。

## 3. 隐藏项默认开启与宿主内存同步

- **Decision**: 优先通过 `ctx.slots.entries('sidebar.right.pane.tab')` 查找宿主 `@deepseek-ai/dsh-client-ui-sidebar-files` 注册项，调用其 `store.create` + `inject` 获取共享闭包上的 `setSearchPreferences(cwd, { showHidden: true })` 直接更新宿主内存 store 与 `localStorage`；同时订阅 `ctx.workspaces` / `ctx.sessions` 变更覆盖新打开工作区；若宿主结构变动导致桥接不可用，则安全降级为写 `localStorage` 并在用户手动展开搜索栏露出眼睛按钮时同步，彻底删除模拟三连点。
- **Rationale**: 宿主 `ui-sidebar-files` 与 `workspace-files` 均未暴露控制默认 `showHidden` 的配置项；`createSnapshotStore` 仅在启动时读取一次 `localStorage` 且不监听 `storage` 事件。经公开的 `ctx.slots.entries` 取得 `setSearchPreferences` 可做到零 DOM 点击、零搜索栏闪烁、零焦点抢占，且临时 store 实例无持久化、无副作用、可随 WeakMap 回收。
- **Alternatives Considered**: 保留模拟三连点（每次打开无隐藏文件目录都会闪烁搜索栏与抢占焦点）；仅写 `localStorage`（新工作区当次打开不生效，必须刷新页面）。

## 4. 右侧栏观察器范围收敛（不合并观察器）

- **Decision**: `hover-mention.ts` 移除观察器；`hidden-files.ts`（仅用于精确标记 `.git`/`.dsh` 等隐藏目录自身半透明，不波及嵌套非隐藏子目录）与 `editable-document.tsx` 各自将观察器绑定到 `[data-rightbar-col]` 容器；`editable-document.tsx` 另对 `document.body` 保留 `subtree: false` 的浅层 `childList` 观察以感知 Portal 顶层 `[data-document-viewer-menu]` 弹层；当 `[data-rightbar-col]` 尚未挂载或重建时，通过浅层/轻量出现检测重新绑定至 `[data-rightbar-col]`。
- **Rationale**: 聊天流式输出高频修改左侧聊天区 DOM，脱离 `document.body` 的 `subtree: true` 观察可使聊天输出期间文件工具观察回调触发次数降为 0，且遵循用户要求不引入合并观察器抽象。
- **Alternatives Considered**: 公共合并观察器分发器（用户明确不需要）；纯 CSS 标记隐藏目录（无法区分 `.dsh` 与其子目录 `.dsh/skills`）。

## 5. `claude-skills` 并发读取上限

- **Decision**: `discoverRoot()` 使用有界并发（上限 `8`）读取候选文件，按原始条目顺序收集结果。
- **Rationale**: 避免大目录一次打开过多文件句柄，同时在 Windows/SSD 上显著压缩多技能串行 `readFile` 延迟，并保持输出顺序确定性、`complete` 标记与 `AbortSignal` 响应行为不变。
- **Alternatives Considered**: 无界 `Promise.all`（极端情况下句柄过多）；保持串行 `for ... await`（多技能冷扫描慢）。
