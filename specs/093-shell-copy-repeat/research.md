# Research: 右侧栏 Shell 卡片复制保留选区与粘贴/撤销连按

## Repository Findings

- [src/client/sidebar-file-tools/terminal-shortcuts.ts](../../src/client/sidebar-file-tools/terminal-shortcuts.ts): `decideTerminalClipboardShortcut` 当前对复制返回 `{ kind: 'copy', clearSelection: true }`，`copyTerminalSelection` 在写入剪贴板后调用 `clearXtermSelection` 派发合成 `mousedown`/`mouseup` 清除 xterm 选区；粘贴与 macOS `Cmd+V` 在 `input.repeat` 为真时返回 `suppress`；Windows/Linux `Ctrl+C` 按住时通过 `copyHoldActive` 抑制重复事件避免误发中断。
- [src/client/sidebar-file-tools/terminal-shortcuts.ts](../../src/client/sidebar-file-tools/terminal-shortcuts.ts): `onKeyDown` 的撤销/重做分支在 `decideTerminalUndoShortcut` 命中后执行 `if (event.repeat) return;`，直接跳过重复事件；撤销基于 `readTerminalDomSnapshot` 读取的 `.xterm-rows` 屏幕文本与 `extractCommandTextAndCursor` 解析的当前命令，再经 `TerminalUndoStack` 与 `planTextDiffSequence` 生成合成按键步骤。
- [src/client/sidebar-file-tools/terminal-shortcuts.ts](../../src/client/sidebar-file-tools/terminal-shortcuts.ts): `runSynthetic` 通过重入标记忽略合成按键，`executeTerminalTextSteps` 向 `.xterm-helper-textarea` 派发 `KeyboardEvent`、`InputEvent` 或 `ClipboardEvent('paste')`，经宿主 `TerminalView` 输入队列异步写入 PTY 并等待 shell 回显更新 `DomRenderer`；因此快速连续撤销请求会早于上一请求的屏幕回显到达。
- [src/client/sidebar-file-tools/terminal-shortcuts.ts](../../src/client/sidebar-file-tools/terminal-shortcuts.ts): 粘贴分支在 `event.stopPropagation()` 后由 `schedulePasteCompletion` 在下一个宏任务检查可信原生 `paste` 是否发生，未发生时读取 `navigator.clipboard.readText()` 派发合成粘贴，并在完成后派发空 `paste` 清除 readline 活动选区高亮；每次按键都会挂接独立监听与定时器并登记到 `pendingCleanups`。
- [src/client/sidebar-file-tools/terminal-input-model.ts](../../src/client/sidebar-file-tools/terminal-input-model.ts): `TerminalUndoStack` 维护撤销/重做快照栈，`undo(current)`/`redo(current)` 基于传入的当前快照返回目标快照并维护反向栈；`decideTerminalUndoShortcut` 只判定按键组合与运行态，不读取 `repeat` 字段。
- [tests/client-terminal-shortcuts.test.ts](../../tests/client-terminal-shortcuts.test.ts): 现有单测断言复制返回 `clearSelection: true`、粘贴与 `Cmd+V` 的 `repeat` 事件返回 `suppress`；撤销分支目前无 `repeat` 纯逻辑判定，仅测试 `decideTerminalUndoShortcut` 与 `TerminalUndoStack`。
- [docs/how-it-works.md](../../docs/how-it-works.md)、[README.md](../../README.md)、[rows/sidebar-file-tools/locale/zh.json](../../rows/sidebar-file-tools/locale/zh.json)、[rows/sidebar-file-tools/locale/en.json](../../rows/sidebar-file-tools/locale/en.json) 与 [docs/known-risks.md](../../docs/known-risks.md): 记录 Shell 卡片复制后清除选区、按键重复抑制及撤销机制说明，需随行为变更同步。

## External References

无。
