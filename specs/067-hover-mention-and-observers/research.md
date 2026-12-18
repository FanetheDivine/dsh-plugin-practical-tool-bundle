# Research: 修复悬停 `@` 位置回归与优化页面监听机制

**Feature Branch**: `fix/067-hover-mention-and-observers` | **Date**: 2026-12-18

## 1. 悬停 `@` 伪元素位置回归与热区交互

- **宿主 DOM 事实（核对自本地 `@deepseek-ai/dsh-client-ui-sidebar-files` `FileTree.tsx` 与 `FileTree.module.css`）**：
  - 文件树行结构为 `li[data-files-entry][data-files-path] > div.row`，内部包含两个直接子元素：
    1. 主操作元素 `button.action`（可打开文件或目录）或 `span.action`（不可打开文件或 `other` 条目）：样式为 `display: flex; flex: 1; gap: 6px; align-items: center; min-width: 0; padding: 5px 10px;`。其子节点为图标（`flex: 0 0 auto`）与名称容器 `<span class="name">`（`min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;`）。
    2. 尾随附加容器 `div.accessory`（`flex: 0 0 auto; padding-right: 10px;`）。
  - 回归原因：`062` 将 `@` 伪元素挂载至 `div.accessory::after`。由于主操作元素具备 `flex: 1`，`div.accessory` 被推至整行最右端，且在 `div.accessory` 非空时不显示。
- **Decision**：将 `@` 伪元素挂载至行内主操作元素 `> :is(button, span):first-child::after`（排除 `div[data-dsh-sft-inline-host]`），配置 `flex: 0 0 auto;`。
- **Rationale**：
  - 主操作元素本身是 `display: flex; gap: 6px;`，`::after` 位于 `<span class="name">` 之后，天然保持与名称右边缘 `6px` 间距。
  - 长名称时 `<span class="name">` 具备 `min-width: 0` 与省略号截断能力，`::after` 不收缩，始终紧邻截断后的名称右侧且不引起横向溢出。
  - 不依赖 `div.accessory`，即使行尾存在附加徽标或处于不可打开文件（`span.action`）行也能正常显示。
  - **悬停变绿**：CSS 不支持 `::after:hover`。在文档捕获/冒泡阶段使用单一 `pointermove` 与 `pointerout` 委托：仅当 `event.target === actionEl` 且指针坐标落在 `::after` 几何矩形内时，为 `actionEl` 设置 `data-dsh-sft-mention-hover="true"`，驱动 `::after` 使用 `var(--dsw-alias-state-success-primary)`；指针离开或移到名称/图标/空白区时立即清除，O(1) 过滤非 `actionEl` 目标。
  - **点击热区判断**：`click` 事件的 `target` 为 `actionEl` 时，根据 `labelEl = actionEl.lastElementChild` 的 `getBoundingClientRect()`、`gap` 与 `::after` 渲染尺寸计算出 `@` 伪元素矩形框；仅当点击坐标命中该矩形框内时阻止默认打开/折叠并写入引用，点击名称、图标或空白行主体保持宿主原行为。
- **Alternatives Considered**：
  - 在 `span.name::after` 上绘制：因 `span.name` 设置了 `overflow: hidden; text-overflow: ellipsis;`，超长文件名截断时会同步裁剪 `::after`。
  - 回退为注入独立 `<button>` 元素：违背 `D-001`（0 额外 DOM 节点与 0 `MutationObserver`）。

## 2. `editable-document.tsx` 右侧栏观察器生命周期修复

- **宿主 DOM 事实（核对自本地 `@deepseek-ai/dsh-client-ui-layout` `AppFrame.tsx`）**：
  - `AppFrame` 始终渲染 `<div className={css.rightbarCol} data-rightbar-col>` 作为其直接子节点，即使右侧栏收起时节点也保留在 DOM 中；仅当插件早于 `AppFrame` 挂载时页面暂不存在 `[data-rightbar-col]`，或在布局切换/宿主热重载时 `[data-rightbar-col]` 可能被销毁并新建。
- **Decision**：
  - 彻底移除 `attachObserver` 对 `document.body` 使用 `{ childList: true, subtree: true }` 的全局深层监听。
  - 将 `portalObserver`（`document.body`，`subtree: false`）与顶层挂载探测整合：通过浅层监听（`subtree: false`）观察 `document.body` 与其一级应用根容器（以及绑定后 `[data-rightbar-col]` 的直接父节点 `frameElement`），在容器首次出现、旧 `observedRightbar` 断连（`!observedRightbar.isConnected`）或被替换为新节点时，立即断开旧 `rightbarObserver` 并绑定新容器。
  - 在 `onCaptureClick` 等交互入口与 `EditableDocumentBody` 挂载期间，若检测到 `observedRightbar` 已断连或尚未绑定，顺便执行一次 O(1) 重连自愈。
- **Rationale**：
  - `document.body`、应用根容器与 `AppFrame` 均仅监听 `{ childList: true, subtree: false }`，完全隔离左侧栏与中间聊天区流式输出带来的高频深层 DOM 变更。
  - 无论初始无右侧栏（`AppFrame` 晚挂载）还是右侧栏容器销毁重建，均能及时接管并同步顶栏视图状态，同时清理旧监听防止内存泄漏。
- **Alternatives Considered**：
  - 定时器轮询 `[data-rightbar-col]`：在无右侧栏界面持续空转消耗 CPU，不如浅层 `MutationObserver` 事件驱动精确。

## 3. 文档同步与一致性核对

- **Findings**：
  - `docs/how-it-works.md` 第 204 行仍描述隐藏文件夹透明度标记，第 209 行仍描述 `hover-mention.ts` 通过 `MutationObserver` 注入名称右侧按钮。
  - `docs/known-risks.md` 第 78、81 行在本次变更后需同步将 `.accessory` 伪元素说明更新为主操作元素 `::after` 与热区坐标委托，并将观察器范围说明更新为包含 `[data-rightbar-col]` 父容器浅层监听。
- **Decision**：同步更新 `docs/how-it-works.md` 与 `docs/known-risks.md`，保持单一真相来源。
