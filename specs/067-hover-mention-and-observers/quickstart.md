# Quickstart & Verification Guide

**Feature Branch**: `fix/067-hover-mention-and-observers` | **Date**: 2026-12-18

## 1. 本地单元与静态检查

在 worktree 根目录执行：

```bash
pnpm format && pnpm check
```

或定向运行相关测试：

```bash
pnpm exec vitest run tests/client-sidebar-hover-mention.test.ts tests/client-sidebar-file-tools.test.ts
```

## 2. 关键验证场景

1. **悬停 `@` 位置与交互（`tests/client-sidebar-hover-mention.test.ts`）**：
   - 验证注入样式挂载于 `> :is(button, span):first-child::after` 且无 `.accessory` 依赖，0 额外 DOM 节点与 0 `MutationObserver`。
   - 模拟短名、长名截断、含附加内容及不可打开文件行：验证坐标命中 `@` 热区时设置 `data-dsh-sft-mention-hover="true"`，点击阻止冒泡并插入引用。
   - 点击名称 `span`、图标或行右侧空白区时，不设置悬停属性、不拦截点击。
   - 卸载清理后样式、`data-dsh-sft-mention-hover` 与 `click`/`pointermove`/`pointerout` 监听全部清除。
2. **右侧栏监听生命周期（`tests/client-sidebar-file-tools.test.ts`）**：
   - 初始存在 `[data-rightbar-col]`：`rightbarObserver` 绑定在 `[data-rightbar-col]`，`frameObserver` 浅层绑定其父节点，`bodyObserver` 浅层绑定 `document.body`。
   - 初始无 `[data-rightbar-col]`：不注册任何 `document.body` `subtree: true` 观察器；右侧栏挂载后自动绑定并执行 `syncViewerMenus`。
   - `[data-rightbar-col]` 被移除并新建后：自动断开旧容器观察器、重绑至新容器并同步状态。
3. **真实 DSH 宿主实机验证（`real-device-test`）**：
   - 启动本地测试宿主并加载当前构建产物。
   - 在真实文件树悬停短文件名、长文件名截断项与目录项：视觉确认 `@` 紧随文件名右侧保留小间距，远离行最右端；鼠标移至 `@` 自身时变为绿色；点击 `@` 成功写入输入框引用且不打开文件/折叠目录；点击文件名正常打开或折叠。
   - 关闭/重开右侧栏或切换面板后验证文档编辑顶栏视图切换按钮同步正常。
