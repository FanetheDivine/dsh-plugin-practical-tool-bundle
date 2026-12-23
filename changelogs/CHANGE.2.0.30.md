# Changelog

## [2.0.30] - 2026-12-23

## Unreleased

- **侧栏能力增强**: 插件文件夹 Tab（`dsh-sft-dir-browser`）顶栏与原生 `files` Tab 同步，移除「返回工作区」按钮并补齐目录内递归文件搜索（含高亮结果树、隐藏项切换、排除规则与 `.gitignore` 设置）与外部应用打开拆分按钮；原生文件 Tab 与插件文件夹 Tab 均支持 `Ctrl+F`（macOS `Cmd+F`）打开并聚焦搜索框。
- **简洁模式**: `codex:communication` 系统提示词补充 Windows 文件链接路径规范，明确要求盘符绝对路径省略前导 `/`（示例 `C:/path#L10`，禁止 `/C:/path`），修复 Windows 下模型输出 `/D:/...` 无效文件链接路径的问题。
