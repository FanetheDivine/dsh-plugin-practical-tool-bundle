# Research: 右侧栏 Shell 卡片输入与选区交互增强

## Repository Findings

- [src/client/sidebar-file-tools/terminal-shortcuts.ts](../../src/client/sidebar-file-tools/terminal-shortcuts.ts): 在 `document` 捕获阶段拦截右侧栏 Shell 卡片（`[data-sidebar-terminal]` 内 `.xterm`）的 `Ctrl+C`/`Ctrl+V`（macOS `Cmd+C`/`Cmd+V`）。当前实现通过非冒泡 `copy` 事件探测 xterm 真实选区、非冒泡 `mousedown`/`mouseup` 清除选区、`.xterm-helper-textarea` 的 `readOnly` 属性判断终端可写态，以及粘贴后派发空 `paste` 清除 readline 活动选区。
- [src/client/sidebar-file-tools/index.tsx](../../src/client/sidebar-file-tools/index.tsx): 在 `sidebar-file-tools` 功能行的浏览器入口中通过 `ctx.effect(() => installTerminalShortcuts(), ...)` 挂载并随功能行热停用自动注销。
- [src/client/sidebar-file-tools/file-shortcuts.ts](../../src/client/sidebar-file-tools/file-shortcuts.ts): `isTextEditingTarget` 将 `[data-sidebar-terminal], .xterm` 视为文本编辑目标，避免文件树快捷键抢占终端卡片。
- [tests/client-terminal-shortcuts.test.ts](../../tests/client-terminal-shortcuts.test.ts): 按[宪章](../../.specify/constitution.md)原则 II 在纯 Node 环境下测试终端快捷键纯逻辑判定函数。
- [docs/how-it-works.md](../../docs/how-it-works.md)、[docs/known-risks.md](../../docs/known-risks.md)、[docs/development.md](../../docs/development.md)、[README.md](../../README.md) 与 [rows/sidebar-file-tools/locale/](../../rows/sidebar-file-tools/locale/): 记录并对外展示 `sidebar-file-tools`（中文「侧栏能力增强」，英文 `Sidebar tools`）的 Shell 卡片交互能力。
- DSH `0.3.0-rc.2` 宿主 `@deepseek-ai/dsh-client-ui-sidebar-terminal`（`TerminalScreen`）在 `<section data-sidebar-terminal>` 下挂载 `@xterm/xterm` 6.0.0（默认 `DomRenderer`）：
  - `DomRenderer` 在 `.xterm-rows` 下为每个视口行渲染一个 `<div>`，在光标单元格内渲染带 `.xterm-cursor` 类名的 `<span>`，在 `.xterm-selection` 下按单元格宽高定位渲染选区矩形。
  - `TerminalScreen` 在终端容器捕获阶段监听 `INPUT_GESTURES`（含 `keydown`、`beforeinput`、`paste`、`compositionend`、`drop`、`mousedown`、`touchstart`），并将 `xterm.onData` 写入 `TerminalView.write(data, typed)`。
  - 浏览器端仅通过输入字节与控制序列与后端 PTY 通信，命令行缓冲区与历史记录由各 shell（Windows 下的 Git Bash / PowerShell / `cmd.exe`、macOS/Linux 下的 `bash` / `zsh`）维护。
  - Git Bash（GNU Readline）默认将 `Up`/`Down`（`\x1b[A`/`\x1b[B`）直接绑定到命令历史切换，在自动折行或多行命令缓冲区中不会先行移动行内光标；`Ctrl+Z`（`\x1a`）在 POSIX shell 发送挂起信号而非撤销（readline 撤销默认为 `\x1f`），在 `cmd.exe` 发送 `^Z`，而在 Windows PowerShell PSReadLine 中已支持撤销。
