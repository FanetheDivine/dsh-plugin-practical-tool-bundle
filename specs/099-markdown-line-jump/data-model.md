# Data Model: Markdown 文件行号跳转高亮修复

## Entities

### 1. `LineNavigationInput`

表示一次渲染周期中传入行导航协调器的只读快照：

| Field | Type | Validation / Notes |
| --- | --- | --- |
| `key` | `string` | 非空稳定键，由 `resolveNavigationKey(tabId, resourceAddress)` 生成 |
| `revision` | `number \| undefined` | 宿主 `tab.navigation.revision`，单调递增；缺省时走无版本号降级路径 |
| `rawLine` | `unknown` | 宿主 `tab.navigation.params.line` 原始值，由 `normalizeNavigationLine` 校验 |
| `draftLoaded` | `boolean` | 文档正文是否已就绪（磁盘首读完成或回退文本可用） |
| `draftFailed` | `boolean` | 磁盘首读是否已失败且无可用正文 |
| `editorReady` | `boolean` | CodeMirror 编辑器实例是否已挂载 |
| `previewDraft` | `boolean` | 当前是否处于未保存草稿的临时富渲染预览态 |

### 2. `LineNavigationAction`

协调器输出的确定性动作联合类型：

| `kind` | Payload | Semantics |
| --- | --- | --- |
| `'noop'` | — | 本次导航已消费或无有效行号，无需操作 |
| `'wait'` | — | 正文或编辑器尚未就绪，等待下次状态更新，不消费 `revision` |
| `'exit-preview'` | — | 当前位于草稿渲染预览态，先退回代码编辑态，不消费 `revision` |
| `'settle'` | `revision: number \| undefined` | 导航无效或加载失败，记录 `revision` 为已消费以防重复处理 |
| `'reveal'` | `line: number`, `revision: number \| undefined` | 同步正文后执行 `editor.revealLine(line)` 并提交已消费记录 |

### 3. `LineNavigationTracker` State

| Map | Key | Value | Lifecycle |
| --- | --- | --- | --- |
| `handled` | `string` (`navKey`) | `number` (`revision`) | `commit` 写入；`clear(key)` 移除单键；插件停用 `reset()` 清空 |
| `fallbackLine` | `string` (`navKey`) | `number` (`line`) | 仅在无 `revision` 时记录上次已定位行号；收到数字 `revision` 或 `clear`/`reset` 时清理 |

## State Transitions

```text
[新导航到达: revision = R, line = L]
  ├── R === handled[key] ─────────────────────────────► noop
  ├── L 无效 ─────────────────────────────────────────► settle(R) ─► handled[key] = R
  ├── draftFailed && !draftLoaded ────────────────────► settle(R) ─► handled[key] = R
  ├── previewDraft === true ──────────────────────────► exit-preview (不写 handled)
  ├── !draftLoaded || !editorReady ───────────────────► wait (不写 handled)
  └── 就绪 ───────────────────────────────────────────► reveal(L, R) ─► 同步正文 ─► editor.revealLine(L) ─► handled[key] = R
```
