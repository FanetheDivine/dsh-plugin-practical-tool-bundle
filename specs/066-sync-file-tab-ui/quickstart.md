# Quickstart & Verification Guide: 同步自定义文件 Tab UI 至官方文件 Tab

**Feature Branch**: `fix/066-sync-file-tab-ui`
**Date**: 2026-12-18

## 1. 本地检查与构建

```sh
pnpm format
pnpm check
pnpm build
```

预期全部命令退出码为 `0`。

## 2. 真实 DSH 宿主对比实测

需覆盖以下三类场景并保留运行现场供用户实测：

1. **无插件官方文件 Tab**：
   - 在未启用本插件的 Profile 中启动 GUI，打开工作区文件 Tab（`files`）。
   - 记录并截图 Tab 芯片、顶栏与文件树结构及计算样式（顶栏高度 `38px`、按钮 `28×28px`、`.body` 内边距 `8px 0 8px 8px`、`margin-right: 2px`、`scrollbar-gutter: stable`、字号 `13px` / 行高 `1.5`）。
2. **有插件 — 工作区文件夹 Tab**：
   - 在启用本插件的 Profile 中打开工作区文件 Tab（`files`）。
   - 验证文件树 UI、路径栏点击编辑及右键菜单正常，无控制台错误。
3. **有插件 — 额外打开的文件夹 Tab**：
   - 在启用本插件的 Profile 中，通过子文件夹右键「在新tab打开」（或 Ctrl/Cmd+左键、路径栏跳转）打开额外文件夹 Tab（`dsh-sft-dir-browser`）。
   - 验证：
     - Tab 芯片使用 `FileTypeIcon kind="folder"` 且无额外包裹节点破坏布局。
     - 顶栏高度 `38px`、按钮 `28×28px`（含 `15px` 图标），保留「返回工作区」与「刷新目录」按钮且不含搜索栏/外部槽位。
     - 文件树外层（`data-files-content`、`data-files-state="tree"`、`data-files-body`）排版、内边距、背景与滚动条留白和官方文件 Tab 一致。
     - 无控制台报错，明/暗主题正常。

## 3. 现场保留

实测完成后保持 GUI 进程运行（`RDT_KEEPALIVE=1`），输出访问地址（不含凭据泄露到跟踪文件）及截图对比结果供用户直接实测验收。
