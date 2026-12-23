# Data Model: 右侧栏 Shell 卡片复制保留选区与粘贴/撤销连按

## Entities

### Clipboard Shortcut Decision

- `kind`: `'copy' | 'paste' | 'suppress' | 'passthrough'`。
- 复制分支仅包含 `kind: 'copy'`，不再携带清除选区标志。
- 粘贴分支保留 `allowNativePaste: true`，可因 `repeat` 事件重复返回。

### Terminal Undo Dispatcher

- `expected`: 上一次撤销/重做请求尚未回显时的目标命令快照 `{ text, cursorOffset }`，初始为 `undefined`。
- 方法 `plan(stack, direction, domSnapshot)`：
  - 当前状态取 `expected`，若 `expected` 与 `domSnapshot` 一致则清除 `expected` 并使用 `domSnapshot`。
  - 调用 `stack.undo(current)` 或 `stack.redo(current)` 得到目标；目标存在时记录为新的 `expected`，不存在时记录当前状态。
  - 返回 `{ current, target }`，目标不存在返回 `undefined`。
- 方法 `invalidate()`：清除 `expected`。
- 失效时机：新编辑键入、删除、粘贴、方向键移动、鼠标点击、命令提交、`Ctrl+C` 中断、历史切换及功能行卸载。

### Terminal Runtime State

- 每个 `.xterm` 实例维护 `undoStack` 与 `undoDispatcher`，与现有提示符状态、导航列号、退格计数共存。
- 撤销快捷键每次 `keydown`（含 `repeat`）调用 `undoDispatcher.plan`，再以 `planTextDiffSequence` 将 `current` 到 `target` 的步骤派发给终端。
- 连续撤销期间无新编辑时，`expected` 在请求间保持；屏幕回显完成后下一次请求读取的 DOM 与 `expected` 相同并自动清除。

### Paste Completion Plan

- 沿用 `{ nativePasteSeen, clipboardText, targetReady }` 输入与 `'paste-clipboard' | 'clear-selection-highlight'` 步骤。
- 每次粘贴 `keydown`（含 `repeat`）独立调度一次完成流程，原生粘贴已发生时只清除高亮，缺失时回退读取剪贴板并写入一次。

## State Transitions

- `idle` --撤销/重做请求--> `pending(expected)` --屏幕回显一致或新请求基于 expected 推进--> `pending(newExpected)` 或 `idle`。
- `pending(expected)` --新编辑/粘贴/点击/提交/中断/历史切换/卸载--> `idle`。
- `selection present` --复制--> `selection present`；--点击/编辑/删除/粘贴/失焦--> 既有清除规则。
