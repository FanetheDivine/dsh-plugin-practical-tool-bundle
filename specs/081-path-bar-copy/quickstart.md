# Quickstart: 顶部路径栏常驻输入与选区复制

**Feature**: `081-path-bar-copy` | **Date**: 2026-12-20

## 前置条件

- 已在 worktree 根目录安装依赖：`pnpm install --offline --frozen-lockfile`。

## 自动化验证

```sh
pnpm format && pnpm run full-check
```

仅运行相关单测：

```sh
pnpm vitest run tests/client-sidebar-file-ops.test.ts
```

预期结果：

- `PATH_BAR_CSS` 包含未聚焦透明两态样式、悬停高亮、聚焦主色边框与原标签隐藏规则，且严格排除 `[data-files-entry]`。
- `installPathBarEdit` 在挂载及 `[data-rightbar-col]` 变化后直接挂载 `[data-dsh-sft-path-edit]`，观察器不向 `document.body` 注册 `subtree: true`，卸载时完整清理。
- `PathBarEditor` 选区不被覆盖，`Enter`、`Escape`、`blur`、`focus`（偏离时）与 `currentPath` 变化均按预期重置输入值。
- `pnpm run full-check`（`typecheck`、`lint`、`test:code`、`build`、`test:dist`）退出码 `0`。

## 手工验证场景

1. 在 DSH 右侧栏打开工作区「文件」Tab，观察顶部路径栏外观无可见边框，悬停呈现浅色高亮；拖拽选中路径中的子串并按 `Ctrl/Cmd+C`，确认剪贴板内容与所选文本一致。
2. 在同一输入框双击或三击选中路径并复制，确认选区稳定不跳转。
3. 编辑路径为无效路径后按 `Enter`，确认弹出错误提示且输入框值重置为当前路径并取消聚焦。
4. 编辑路径为有效目录或文件后按 `Enter`，确认打开目标新 Tab 且原 Tab 路径栏重置为原路径。
5. 编辑路径后分别按 `Escape` 与点击外部失焦，确认输入值均重置为当前路径。
6. 在自定义目录浏览 Tab 与文档预览 Tab 重复上述复制与跳转操作，确认行为一致。
