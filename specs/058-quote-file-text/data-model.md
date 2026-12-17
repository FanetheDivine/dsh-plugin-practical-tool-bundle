# Data Model: 引用右侧文件文本并点击跳转

**Feature**: `058-quote-file-text` | **Date**: 2026-12-17

## Entities

### 1. `LineColRange`（1-based 行列范围）

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `startLine` | `number` | 正整数（>= 1） | 起始 1-based 行号 |
| `startCol` | `number` | 正整数（>= 1） | 起始 1-based 列号（行内 UTF-16 偏移 + 1） |
| `endLine` | `number` | 正整数（>= `startLine`） | 结束 1-based 行号 |
| `endCol` | `number` | 正整数（>= 1；同行时 >= `startCol`） | 结束 1-based 列号（排他边界对应字符索引 + 1） |

### 2. `TextQuotePayload`（文本引用载荷）

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `path` | `string` | 非空 | 文件绝对路径（工作区根目录已知时按宿主 `resolveWorkspacePath` 解析，未知时回退原路径） |
| `startLine` | `number` | 正整数 | 起始行 |
| `startCol` | `number` | 正整数 | 起始列 |
| `endLine` | `number` | 正整数 | 结束行 |
| `endCol` | `number` | 正整数 | 结束列 |
| `text` | `string` | 非空 | 选中的原始文本内容 |

派生字段：
- `label`: `${basenameOf(path)} ${startLine}:${startCol}-${endLine}:${endCol}`（芯片展示标签，与 DSH `@` 一致）
- `header`: `${path} ${startLine}:${startCol}-${endLine}:${endCol}`（序列化头与悬停提示头）
- `serialized`: `[${header}](${escapeQuoteBody(text)})`

### 3. `TextQuoteChipReference`（输入框原生引用芯片载荷）

与宿主 `ReferenceInsert` 契约对齐：
- `source`: `'dsh-sft-text-quote'`
- `ref`: `serialized`
- `label`: `label`
- `appearance`: `'file'`
- `clipboardText`: `serialized`

### 4. `PendingTextQuoteJump`（待执行跳转请求）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `number` | 单调递增请求序号，保证幂等消费 |
| `address` | `string` | 目标 `dsh-resource://file/...` 资源地址 |
| `path` | `string` | 引用记录中的原始路径 |
| `startLine` | `number` | 目标起始行（1-based） |
| `startCol` | `number` | 目标起始列（1-based） |
| `endLine` | `number` | 目标结束行（1-based） |
| `endCol` | `number` | 目标结束列（1-based） |
| `createdAt` | `number` | 请求时间戳，用于超时自动过期清理 |

## State Transitions

1. **选区 → 浮窗显示**：
   - 前置条件：目标文件 `isAddressDirty(address) === false` 且视图为代码/源码编辑态或 Markdown 渲染态，选区非空。
   - 转换：计算 `TextQuotePayload` 与锚点坐标 → 展示「引用文本 / Quote text」浮窗。
   - 退出条件：选区折叠为空 / 文件变为未保存 / 点击浮窗外 / 按 Esc / 切换 Tab / 卸载插件 → 隐藏浮窗。
2. **浮窗点击 → 写入对话输入框**：
   - 解析当前会话 `sessionId` 与 `SessionInput`。
   - 可写时 `addReferences([chip])` + `focus()` → 清空选区并隐藏浮窗。
   - 不可写时保留草稿并展示本地化失败提示。
3. **芯片点击 → 打开文件、切代码模式并选中**：
   - 解析 `TextQuotePayload` → 构造目标地址 → 写入 `PendingTextQuoteJump` → 调用 `sidebarRight.openResource`。
   - 若目标 Tab 当前处于富渲染态或草稿预览态 → 触发切换至代码模式。
   - `EditableDocumentBody` 确认地址匹配且 `draft.loaded === true` → 消费该 `PendingTextQuoteJump` → 钳制行列边界 → 滚动居中并选中范围。
   - 若目标文件打开或读取失败 → 清理待处理跳转并提示本地化错误。
