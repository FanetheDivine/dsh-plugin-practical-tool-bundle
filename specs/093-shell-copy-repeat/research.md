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

## Technical Decisions

### Decision 1: 复制动作保留选区

- **Decision**: 从 `TerminalShortcutDecision` 的复制分支移除 `clearSelection` 字段，`copyTerminalSelection` 只写入剪贴板，不再调用 `clearXtermSelection`。
- **Rationale**: 复制读取选区文本已经通过非冒泡 `copy` 事件完成，不依赖清除选区；移除合成 `mousedown`/`mouseup` 后选区高亮自然保留，后续编辑继续复用既有选区删除/替换规则。
- **Alternatives considered**: 复制后延迟清除选区会与用户连续复制竞态且需求要求保留；只改控制器保留字段会导致决策语义与行为不一致。

### Decision 2: 粘贴与撤销允许按键重复事件

- **Decision**: `decideTerminalClipboardShortcut` 在粘贴分支移除 `repeat` 抑制，Windows/Linux 与 macOS 的粘贴快捷键每次 `repeat` 事件均返回粘贴动作；撤销/重做分支移除 `if (event.repeat) return;`，每次重复事件均进入撤销或重做步骤。
- **Rationale**: 浏览器与系统按住快捷键时持续派发带 `repeat` 标记的 `keydown`，现有显式抑制是连按只生效一次的直接原因；保留 `Ctrl+C` 的 `repeat` 抑制继续避免按住复制时误发中断。
- **Alternatives considered**: 在控制器轮询按键状态模拟连发会引入定时器与丢事件风险；保留 `repeat` 抑制只放宽快速独立按键无法覆盖按住连按。

### Decision 3: 连续撤销基于预期命令快照推进

- **Decision**: 在 `terminal-input-model.ts` 新增纯逻辑 `TerminalUndoDispatcher`，记录上一次撤销/重做请求的目标命令快照。屏幕回显未追上前，下一次请求以该预期快照作为当前状态调用 `TerminalUndoStack.undo/redo` 并规划差分；屏幕已回显到预期或发生新编辑、粘贴、鼠标点击、提交、中断与历史切换时清除预期。
- **Rationale**: 合成按键经宿主输入队列异步写入 PTY，按键重复间隔可短于 shell 回显；直接读取过期的 `DomRenderer` 快照会把同一删除重复发往已变更的命令行，造成多删或覆盖。按预期状态逐级计算差分并顺序发送可使最终结果等价于逐个手动撤销，且纯逻辑类可在 Node 环境单测。
- **Alternatives considered**: 轮询 DOM 等待回显再执行会阻塞连按并需要定时器；仅排队计数仍要在回显后重读快照，延迟明显且依赖渲染时序。
