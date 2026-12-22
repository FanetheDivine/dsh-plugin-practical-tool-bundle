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
  - `xterm` 在 `.xterm-helper-textarea` 捕获 `keydown`（通过 `evaluateKeyboardEvent` 生成 `\x7f`、`\x1b[3~`、`\x1b[D`、`\x1b[C`、`\x15`）与 `input`（`inputType === 'insertText'` 直接转发 `event.data`）。
  - 浏览器端仅通过输入字节与控制序列与后端 PTY 通信，命令行缓冲区与历史记录由各 shell（Windows 下的 Git Bash / PowerShell / `cmd.exe`、macOS/Linux 下的 `bash` / `zsh`）维护。
  - Git Bash（GNU Readline）默认将 `Up`/`Down`（`\x1b[A`/`\x1b[B`）直接绑定到命令历史切换，在自动折行或多行命令缓冲区中不会先行移动行内光标；`Ctrl+Z`（`\x1a`）在 POSIX shell 发送挂起信号而非撤销，在 `cmd.exe` 发送 `^Z`，而在 Windows PowerShell PSReadLine 中支持撤销。
- `node-pty` 实测复现（Git Bash `bash.exe -i`，`TERM=xterm-256color`，无 UTF-8 `LANG`/`LC_ALL`）：粘贴包含中文 UTF-8 字符（例如 `你好`）后发送退格键 `\x7f`，readline 按 UTF-8 字节数计次并回退对应显示列数，最终输出 `\r\u001b[K` 将提示符 `$ ` 整段抹除。

## Technical Decisions

### Decision 1: 纯函数屏幕几何与提示符边界解析模型

- **Decision**: 新建 [src/client/sidebar-file-tools/terminal-input-model.ts](../../src/client/sidebar-file-tools/terminal-input-model.ts)，将 Unicode 显示宽度计算（`charDisplayWidth` / `stringDisplayWidth` / `displayColToCharIndex`）、Shell 提示符前缀识别与活动命令区域边界推导（`matchShellPromptPrefix` / `detectTerminalPrompt`）、选区可编辑性判定与删除序列规划（`validateEditableSelection` / `planSelectionDeleteSequence`）、多行上下移动规划（`planLineNavigation`）以及基于实时快照的差分撤销/重做（`TerminalUndoStack` / `planTextDiffSequence`）全部实现为无 DOM 依赖的纯函数。
- **Rationale**: 满足[宪章](../../.specify/constitution.md)原则 II 纯 Node 单元测试与确定性约束；同时将 DOM 读取收敛在 `terminal-shortcuts.ts` 的 `readTerminalDomSnapshot` 中，仅依赖 `@xterm/xterm` `DomRenderer` 的 `.xterm-rows`、`.xterm-cursor`、`.xterm-selection` 与 `.xterm-viewport` 标准元素。
- **Alternatives considered**: 覆写 `sidebar.right.pane.tab` 槽位重建终端组件或经 React Fiber 反射读取 `Terminal` 实例会强耦合宿主内部实现，维持 DOM + 捕获事件桥接方案。

### Decision 2: 通过合成原生 `KeyboardEvent`、`InputEvent` 与 `ClipboardEvent('paste')` 驱动 PTY 输入

- **Decision**: 对已聚焦的 `.xterm-helper-textarea`，控制键（`Backspace`、`Delete`、`ArrowLeft`、`ArrowRight`）经带重入标记的合成 `KeyboardEvent('keydown')` 驱动 `xterm` 的 `evaluateKeyboardEvent`（自动适配 `applicationCursorKeys` 等状态）；单行插入文本经 `InputEvent('input', { inputType: 'insertText', data })` 交付；含换行的多行恢复文本经 `ClipboardEvent('paste')` 与空 `paste` 清理交付以保留单次多行插入语义。
- **Rationale**: `TerminalScreen` 将 `keydown`、`input` 与 `paste` 纳入 `INPUT_GESTURES`，所有合成事件均按 `typed: true` 有序进入 `TerminalView.write()` 队列，保持与宿主输入法、光标显示和发送窗口机制完全兼容。
- **Alternatives considered**: 尝试直接构造 `\x1b[D` 字符串写入 `paste` 在启用括号粘贴模式的终端会被包裹为字面文本，放弃。

### Decision 3: 前台运行态与全屏 TUI 放行保护及提示符边界保护

- **Decision**: 在每个终端卡片维护轻量运行时状态（按 `.xterm` 元素 `WeakMap` 隔离）：记录用户提交命令（`Enter` / 无选区 `Ctrl+C`）后是否正在等待新提示符、当前锁定的提示符前缀、上下键粘性列号 `preferredNavigationCol` 与 `TerminalUndoStack`。当处于只读态、`enable-mouse-events`、光标隐藏、视口回滚浏览历史或无活动提示符（含前台阻塞命令运行中）时，删除、上下方向键与 `Ctrl+Z` 全部放行原生行为。退格到达提示符边界 `(startRow, promptEndCol)` 时拦截 `Backspace`，阻止包括多字节 UTF-8 粘贴后退格在内的任何越界删除破坏 `$ ` 提示符。
- **Rationale**: 既保证日常提示符编辑态的选中删除、多行移动、撤销重做与 `$ ` 保护，又确保 `vim`、`less`、`htop`、`sleep` 等交互或阻塞进程完全不受干扰。
- **Alternatives considered**: 无条件拦截 `Ctrl+Z` 或仅靠静态正则扫描全部历史行会误抢占阻塞进程挂起信号或把旧输出中的提示符误判为当前命令起点，放弃。
