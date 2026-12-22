# Data Model: 右侧栏 Shell 卡片输入与选区交互增强

## Pure Model Entities (`src/client/sidebar-file-tools/terminal-input-model.ts`)

### 1. `TerminalShellKind`

- `'posix' | 'powershell' | 'cmd'`：由活动提示符前缀识别的 shell 方言，决定次级续行与多行换行策略。

### 2. `TerminalCursorSnapshot`

| Field | Type | Description |
| --- | --- | --- |
| `row` | `number` | 光标所在视口行索引（0-based） |
| `col` | `number` | 光标所在显示列索引（0-based，宽字符占 2 列） |
| `visible` | `boolean` | `.xterm-cursor` 是否存在且位于当前视口 |

### 3. `TerminalSelectionRange`

| Field | Type | Description |
| --- | --- | --- |
| `startRow` | `number` | 规范化选区起始视口行（0-based） |
| `startCol` | `number` | 规范化选区起始显示列（0-based，含） |
| `endRow` | `number` | 规范化选区结束视口行（0-based） |
| `endCol` | `number` | 规范化选区结束显示列（0-based，不含） |
| `text` | `string` | `copy` 事件探测到的选区纯文本 |

### 4. `TerminalPromptInfo`

| Field | Type | Description |
| --- | --- | --- |
| `startRow` | `number` | 当前命令起点所在视口行 |
| `endRow` | `number` | 当前命令末行所在视口行 |
| `promptEndCol` | `number` | `startRow` 上提示符结束后的首列（`>= 1`） |
| `promptPrefix` | `string` | 命中的提示符前缀文本（如 `"$ "`、`PS D:\\repo> `） |
| `shellKind` | `TerminalShellKind` | 识别到的 shell 方言 |

### 5. `TerminalEditSnapshot` & `TerminalUndoStack`

| Field | Type | Description |
| --- | --- | --- |
| `text` | `string` | 当前可编辑命令文本（不含提示符，行间由 `\n` 或软折行拼接） |
| `cursorOffset` | `number` | 光标在 `text` 中的字符偏移（`0 <= cursorOffset <= text.length`） |
| `undoEntries` | `TerminalEditSnapshot[]` | 撤销历史栈（上限 100 条） |
| `redoEntries` | `TerminalEditSnapshot[]` | 重做历史栈 |

### 6. `TerminalTextStep`

| Step Kind | Fields | Description |
| --- | --- | --- |
| `move-left` | `count: number` | 派发 `count` 次 `ArrowLeft` 合成键盘事件 |
| `move-right` | `count: number` | 派发 `count` 次 `ArrowRight` 合成键盘事件 |
| `backspace` | `count: number` | 派发 `count` 次 `Backspace` 合成键盘事件 |
| `insert-text` | `text: string; bracketed: boolean` | 无换行经 `InputEvent('insertText')`、含 `\n` 经括号 `paste` 写入 |

## State Transitions

1. **命令提交 / 中断（`Enter` / 无选区 `Ctrl+C`）**：标记 `awaitingNewPrompt = true`，保存 `submittedRow`，清空 `preferredNavigationCol`；直到观察到新的空闲提示符行才恢复提示符编辑增强并重置 `TerminalUndoStack`。
2. **命令行内按键（键入 / `Backspace` / `Delete` / `Ctrl+V` / 选区删除）**：在修改前按策略记录 `TerminalUndoStack` 检查点；除 `ArrowUp`/`ArrowDown` 外均清空 `preferredNavigationCol`。
3. **撤销 / 重做（`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`）**：从实时 DOM 快照读取当前 `(text, cursorOffset)`，由 `TerminalUndoStack` 弹出目标快照，经 `planTextDiffSequence` 计算最小移动+删除+插入步骤执行。
