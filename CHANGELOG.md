# Changelog

## Unreleased

- 修复 DSH 桌面端代码编辑态按 `Ctrl/Cmd+/`、`Ctrl/Cmd+?`、`Ctrl/Cmd+Shift+/` 被宿主「快捷键」速查抢占的问题：焦点位于插件编辑器正文时由编辑器接管并切换注释，只读与无注释语法文件静默消费，焦点移出编辑器后宿主快捷键行为保持不变。
