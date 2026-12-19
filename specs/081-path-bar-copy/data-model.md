# Data Model: 顶部路径栏常驻输入与选区复制

**Feature**: `081-path-bar-copy` | **Date**: 2026-12-20

本修复仅调整前端 DOM 挂载与受控输入框状态流转，不涉及持久化存储或后端接口数据结构变更。

## 组件与状态实体

### PathBarEditor（常驻路径输入框）

- `currentPath`: string — 当前路径标签对应的规范展示路径（源自 `labelEl.title` 等属性）。
- `value`: string — `<Input>` 当前受控值，初始等于 `currentPath`。
- `busy`: boolean — 提交 `/ops/resolve` 导航期间为 `true`，禁用重复提交。

状态流转与值重置规则：

- 初始挂载 / `currentPath` 变化：`value` 同步为 `currentPath`，不主动调用 `focus()` 或 `setSelectionRange()`。
- 用户键入（`onChange`）：`value` 更新为键入文本。
- `onFocus`：若 `!busy && value !== currentPath`，重置 `value` 为 `currentPath`；若 `value === currentPath` 则不更新状态，保留当前鼠标或键盘选区。
- `Enter`（非 IME 组合态）：
  - `value.trim()` 为空或等于 `currentPath`：重置 `value` 为 `currentPath` 并失焦。
  - `value.trim()` 为新路径：置 `busy = true` 并执行 `onSubmit`；完成后无论成功或失败均恢复 `busy = false`、重置 `value` 为 `currentPath` 并失焦。
- `Escape`：阻止默认行为、重置 `value` 为 `currentPath` 并失焦。
- `onBlur`：若 `!busy`，重置 `value` 为 `currentPath`。

### MountedPathBar（DOM 挂载记录）

- `host`: HTMLElement — 插入在隐藏标签之前的 `<div data-dsh-sft-path-edit="files|preview">` 容器。
- `root`: Root — React 19 `createRoot` 挂载根。
- `origin`: `'files' | 'preview'` — 路径栏来源视图类型。
- `prevDisplay`: string — 原路径标签被隐藏前的内联 `display` 样式，卸载时恢复。
- `currentPath`: string — 最近一次同步到的当前路径，用于检测属性变更并驱动重渲染。
