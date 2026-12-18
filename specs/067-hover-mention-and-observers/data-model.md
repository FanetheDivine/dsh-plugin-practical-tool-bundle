# Data Model: 修复悬停 `@` 位置回归与优化页面监听机制

**Feature Branch**: `fix/067-hover-mention-and-observers` | **Date**: 2026-12-18

## 1. 悬停 `@` 伪元素热区与状态实体

| 字段 / 属性 | 宿主载体 | 说明 |
| --- | --- | --- |
| `MENTION_STYLE_ID` | `<style id="dsh-sft-mention-style">` | 注入至 `document.head`，定义 `> :is(button, span):first-child::after` 伪元素样式与 `[data-dsh-sft-mention-hover="true"]` 绿色高亮规则。 |
| `MENTION_HOVER_ATTR` (`data-dsh-sft-mention-hover`) | 行内主操作元素（`button` / `span`） | 仅在指针位于 `@` 伪元素热区矩形内时设置为 `"true"`；离开热区、移动至其他节点或控制器卸载时立即移除。 |
| 热区几何计算（`MentionRect`） | 运行时临时计算（无持久化） | 基于主操作元素 `lastElementChild`（名称 `span`）右边界、容器 `gap`（默认 `6px`）及 `::after` 伪元素尺寸（默认 `20×20`）实时推导，用于 `click` 拦截与 `pointermove` 悬停判定。 |

### 状态流转

1. 鼠标进入条目行（非 `data-dsh-sft-inline-host`，条目为 `file` 或 `directory`）→ CSS `:hover` 立即在主操作元素末尾绘制次级颜色 `@`。
2. 鼠标移入 `@` 伪元素区域（`event.target === actionEl` 且坐标命中 `MentionRect`）→ 写入 `data-dsh-sft-mention-hover="true"`，`@` 切换为宿主成功色并保持手型指针。
3. 鼠标离开 `@` 区域、移至名称/图标、或离开行（`pointerout` / `pointermove`）→ 清除 `data-dsh-sft-mention-hover`。
4. 点击时（捕获阶段）命中 `MentionRect` → 阻止默认事件与冒泡，校验并写入宿主对话引用；否则放行宿主打开文件或折叠目录。

## 2. 右侧栏文档菜单协调器观察器状态

| 状态字段 | 类型 | 说明 |
| --- | --- | --- |
| `observedRightbar` | `Element \| null` | 当前由 `rightbarObserver` 监听的 `[data-rightbar-col]` 实例引用。 |
| `observedFrame` | `Element \| null` | 当前由 `frameObserver` 浅层监听的 `[data-rightbar-col]` 父容器引用，用于感知 `[data-rightbar-col]` 卸载或重建。 |
| `rightbarObserver` | `MutationObserver \| undefined` | 深层监听 `observedRightbar`（`subtree: true` + `attributeFilter`）。 |
| `frameObserver` | `MutationObserver \| undefined` | 浅层监听 `observedFrame`（`childList: true, subtree: false`）。 |
| `bodyObserver` | `MutationObserver \| undefined` | 浅层监听 `document.body` 及未绑定右栏时的直接子容器（`childList: true, subtree: false`），兼具顶层 Portal 弹层捕获与 `[data-rightbar-col]` 出现感知。 |

### 绑定与重连规则

- 若 `observedRightbar !== null && observedRightbar.isConnected !== false`：维持当前绑定。
- 若 `observedRightbar` 变为断连状态或 `document.querySelector('[data-rightbar-col]')` 返回新节点：断开旧 `rightbarObserver` 与旧 `frameObserver`；若存在新节点则立即重新绑定并执行 `syncViewerMenus(document)`，否则回退浅层等待。
- 协调器卸载时：断开上述全部观察器并清空引用。
