# Data Model: 编辑态展示选中文本信息

## SelectionSummary（选区信息摘要）

代表编辑态主选区当前需要在工具栏展示的结构化信息。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `count` | `number` | 选中文本按 Unicode 码点统计的数量，包含空格与换行 |
| `range` | `string` | 1-based 起止行列字符串，格式 `L<起始行>:C<起始列>-L<结束行>:C<结束列>` |

### 派生规则

- `count` 来自 `countSelectionChars(selection.text)`：按 Unicode 码点遍历字符串，每个码点计 1；`\n` 与空格各计 1。
- `range` 来自 `formatSelectionRange(selection)`：直接使用 `CodeEditorSelection` 的 `startLine`、`startCol`、`endLine`、`endCol`，格式化为 `L${startLine}:C${startCol}-L${endLine}:C${endCol}`。
- 当主选区以换行结尾且终点位于下一行行首时，`endLine` 为下一行行号、`endCol` 为 `1`。

## 展示状态

| 状态 | 取值 | 说明 |
| --- | --- | --- |
| `selectionInfo` | `SelectionSummary \| null` | `null` 表示当前无主选区，不渲染选区信息 |

### 状态转换

| 事件 | 转换 |
| --- | --- |
| 编辑器上报非空主选区 | 更新为 `summarizeSelection(selection)` |
| 编辑器上报空选区 | 置为 `null` |
| 选区内文本编辑或文档变化 | 编辑器重新上报选区，按最新选区更新或清空 |
| 切换文件地址 | 置为 `null` |
| 进入临时草稿渲染态 | 不渲染选区信息，状态保留至返回编辑态 |
| 切换宿主语言 | 状态不变，渲染时按当前 `t` 重新格式化 |

## 本地化文案模型

- 字典键：`sidebarFileTools.editor.selectionInfo`。
- 占位符：`{count}`、`{range}`。
- 中文模板：`{count}字, {range}`。
- 英文模板：`{count} chars, {range}`。
