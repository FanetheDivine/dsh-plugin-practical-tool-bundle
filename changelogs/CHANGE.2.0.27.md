# Changelog

## [2.0.27] - 2026-12-22

## Unreleased

### Added

- 侧栏能力增强：增强右侧栏 Shell 卡片输入与选区交互，支持选中命令行文本直接删除及输入/粘贴替换（选区命中历史输出或提示符时仅清除选区）、多行与折行命令按 `↑`/`↓` 先行内上下移动再到首末行边界切换历史命令、空闲命令行 `Ctrl+Z` 撤销与 `Ctrl+Y`/`Ctrl+Shift+Z` 重做（macOS 对应 `Cmd+Z`/`Cmd+Shift+Z`）。

### Fixed

- 侧栏能力增强：修复右侧栏 Shell 卡片粘贴英文或中文文本后按 `Backspace` 可误删 `$ ` 提示符的问题。
- 侧栏能力增强：限定右侧文件树 `file` 与 `directory` 上下文菜单仅在右侧文件树条目行、根目录路径栏与空白区域显示文件管理操作，修复对话区 Markdown 渲染的文件链接（`.GRA1Wq_fileMention.GRA1Wq_fileLink`）等非文件树区域右键误出现「新建文件夹」「删除」等问题。
