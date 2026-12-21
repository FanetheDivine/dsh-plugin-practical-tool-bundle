# Research: 侧栏 Shell 卡片粘贴后清除内容选中态

## Repository Findings

- `src/client/sidebar-file-tools/terminal-shortcuts.ts` 在文档捕获阶段拦截右侧栏 Shell 卡片（`[data-sidebar-terminal]` 内 `.xterm`）的 `Ctrl+C`/`Ctrl+V`（macOS `Cmd+C`/`Cmd+V`）；粘贴分支停止 `keydown` 传播、聚焦 `.xterm-helper-textarea`，以浏览器原生 `paste` 优先并在同轮宏任务未观测到原生 `paste` 时读取 `navigator.clipboard.readText()` 派发合成 `paste`。
- `tests/client-terminal-shortcuts.test.ts` 覆盖终端快捷键纯函数判定与选区清除修饰键，遵循宪章原则 II 的纯函数单测约束。
- `docs/how-it-works.md` 的「侧栏能力增强」小节记录 Shell 卡片快捷键机制，机制变化需同步更新。
- DSH `0.3.0-rc.2` 的右侧栏终端在 `[data-sidebar-terminal]` 内挂载 `@xterm/xterm` 6.x；`xterm` 在 `.xterm-helper-textarea` 上监听 `paste`，调用 `e.stopPropagation()`，按 `decPrivateModes.bracketedPasteMode` 决定是否用 `ESC[200~` / `ESC[201~` 包裹文本后触发 `onData`，并把输入框值清空。
- `@xterm/xterm` 在粘贴模式开启时，对空文本的 `paste` 事件只触发空的括号粘贴帧；模式关闭时触发空数据 `onData`，DSH 的终端模型 `write('')` 直接忽略。因此完成一次粘贴后补发空 `paste` 可仅在启用括号粘贴的终端产生协议帧。
- Git Bash（readline 5.1+）默认启用 `enable-bracketed-paste` 与 `enable-active-region`，括号粘贴插入的文本以反显活动选区显示，直到后续按键移动光标才清除；`cmd.exe` 与 Windows PowerShell 5.1 未启用括号粘贴，不出现该高亮。
- 在隔离实机 DSH `0.3.0-rc.2` 中验证：原生 `paste` 后 `.xterm-helper-textarea` 残留剪贴板文本；向输入框派发空 `ClipboardEvent('paste')` 后，Git Bash 单行与多行粘贴的活动选区高亮立即清除，多行文本仍作为当前命令缓冲区内容保留且不执行；`cmd.exe` 无额外可见输出且输入框清空。
