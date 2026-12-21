# Data Model: 侧栏 Shell 卡片 Ctrl+C/V 快捷键增强与功能行更名

## Entities

### 1. TerminalPlatform

标识客户端运行平台，用于决定主剪贴板修饰键规则。

| 值 | 含义 |
| --- | --- |
| `'macos'` | macOS（`Cmd+C`/`Cmd+V` 复制粘贴，`Ctrl+C` 保持终端中断） |
| `'other'` | Windows 与 Linux（`Ctrl+C` 条件复制/中断，`Ctrl+V` 粘贴，兼容 `Ctrl+Shift+C/V`） |

### 2. TerminalShortcutInput

纯逻辑判定函数 `decideTerminalClipboardShortcut` 的只读输入快照。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `platform` | `TerminalPlatform` | 客户端平台 |
| `code` | `string` | 物理键码（如 `'KeyC'`、`'KeyV'`），可为空字符串 |
| `key` | `string` | 逻辑键名（如 `'c'`、`'C'`、`'v'`、`'V'`） |
| `ctrlKey` | `boolean` | Ctrl 修饰键状态 |
| `metaKey` | `boolean` | Meta / Command 修饰键状态 |
| `shiftKey` | `boolean` | Shift 修饰键状态 |
| `altKey` | `boolean` | Alt / Option 修饰键状态 |
| `altGraph` | `boolean` | AltGraph 修饰态（为 `true` 时一律放行） |
| `isComposing` | `boolean` | 输入法组合态标记（含 `keyCode === 229` 归一化） |
| `repeat` | `boolean` | 是否为长按自动重复事件 |
| `hasSelection` | `boolean` | 终端当前是否存在非空选中文本 |
| `writable` | `boolean` | 终端是否处于可写状态（`!textarea.readOnly`） |
| `copyHoldActive` | `boolean` | 本次按下 `Ctrl+C` 已执行过复制且尚未松键（用于阻止长按误中断） |

### 3. TerminalShortcutDecision

`decideTerminalClipboardShortcut` 的纯函数输出联合类型。

| `kind` | 附加字段 | 行为语义 |
| --- | --- | --- |
| `'copy'` | `clearSelection: true` | 阻止默认与传播；写入系统剪贴板并清除终端选区 |
| `'paste'` | `allowNativePaste: true` | 仅阻止传播以跳过 `xterm` `keydown`，允许原生 `paste` 执行，未触发时异步回退读剪贴板 |
| `'suppress'` | 无 | 阻止默认与传播，不向终端发送控制字符也不执行读写（用于只读粘贴、无选区 `Ctrl+Shift+C`/`Cmd+C`、重复防误触） |
| `'passthrough'` | 无 | 不干预事件，交由终端与浏览器默认处理（包括无选区 `Ctrl+C` 中断、非目标按键、IME 组合态、带 Alt 组合键） |

### 4. Sidebar Row Metadata

`rows/sidebar-file-tools/locale/{zh,en}.json` 导出的行展示元数据。

| 语言 | `meta.title` | `meta.description` 覆盖范围 |
| --- | --- | --- |
| `zh` | `侧栏能力增强` | 既有文件树与编辑器增强 + 右侧栏 Shell 卡片 `Ctrl+C`/`Ctrl+V` 增强 |
| `en` | `Sidebar tools` | 既有文件树与编辑器增强 + sidebar terminal `Ctrl+C`/`Ctrl+V` enhancement |

## State Transitions

```text
[Idle]
  ├─ keydown Ctrl+C (Win/Linux, hasSelection=true, repeat=false)
  │    -> decision: copy (clearSelection=true)
  │    -> state: copyHoldActive = true
  ├─ keydown Ctrl+C (repeat=true, copyHoldActive=true)
  │    -> decision: suppress (阻止长按误中断)
  ├─ keyup KeyC / window blur
  │    -> state: copyHoldActive = false -> [Idle]
  ├─ keydown Ctrl+C (Win/Linux, hasSelection=false, copyHoldActive=false)
  │    -> decision: passthrough (发送 ^C 中断) -> [Idle]
  ├─ keydown Ctrl+V / Ctrl+Shift+V / Cmd+V (writable=true, repeat=false)
  │    -> decision: paste (allowNativePaste=true)
  │    -> 等待原生 paste；若同轮宏任务未触发则回退 clipboard.readText -> 合成 paste
  └─ keydown Ctrl+V / Ctrl+Shift+V / Cmd+V (writable=false)
       -> decision: suppress (禁止向只读/已退出终端写入) -> [Idle]
```
