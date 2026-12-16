# Changelog

## [2.0.14] - 2026-12-16

## Unreleased

- 右侧文件栏增强：文件与文件夹行悬停显示 `@` 按钮，点击后按光标位置将引用芯片添加到当前对话，并保留原生右键「添加到对话」。
- 后台任务等待规范：按宿主 `toolStep` 声明与 PTC SDK 绑定判定后台任务工具，恢复简洁模式、标准模式与 PTC 等会话中的 `## Background jobs` 规则段。
- pwsh 替换为 bash：Windows 替换生效会话移除 `tool:bash` 重复的退出码提示，保留宿主 `tool:pwsh` 的 Windows 规则说明。
