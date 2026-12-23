# Data Model: Markdown 文件行号跳转高亮修复

## Entities

### 1. `LineNavigationInput` / `LineNavigationAction` / `LineNavigationTracker`

| Field / Member | Type | Validation / Notes |
| --- | --- | --- |
| `LineNavigationInput.key` | `string` | 非空稳定键，由 `resolveNavigationKey(tabId, resourceAddress)` 生成 |
| `LineNavigationInput.revision` | `number \| undefined` | 宿主 `tab.navigation.revision`，单调递增；缺省时走无版本号降级路径 |
| `LineNavigationInput.rawLine` | `unknown` | 宿主 `tab.navigation.params.line` 原始值，由 `normalizeNavigationLine` 校验 |
| `LineNavigationInput.draftLoaded` | `boolean` | 正文是否已就绪 |
| `LineNavigationInput.draftFailed` | `boolean` | 正文加载是否失败且无可用文本 |
| `LineNavigationInput.editorReady` | `boolean` | 目标视图容器/编辑器是否已挂载 |
| `LineNavigationInput.previewDraft` | `boolean` | 当前是否处于未保存草稿渲染预览态 |
| `LineNavigationAction.kind` | `'noop' \| 'wait' \| 'exit-preview' \| 'settle' \| 'reveal'` | 确定性调度动作 |
| `LineNavigationTracker.handled` | `Map<string, number>` | 记录各导航键已消费的 `revision` |
| `LineNavigationTracker.fallbackLine` | `Map<string, number>` | 无 `revision` 时的降级去重记录 |

### 2. `MarkdownBlockNode` & `MarkdownLineTarget`

用于纯函数将 Markdown 源码的 1-based 行号映射到 `MarkdownText` DOM 树结构位置：

| Field | Type | Validation / Notes |
| --- | --- | --- |
| `MarkdownBlockNode.kind` | `'heading' \| 'paragraph' \| 'list' \| 'table' \| 'code' \| 'blockquote' \| 'hr'` | 与 `MarkdownText` 顶层及容器内渲染块一一对应 |
| `MarkdownBlockNode.startLine` | `number` | 1-based 起始行号（`>= 1`） |
| `MarkdownBlockNode.endLine` | `number` | 1-based 结束行号（`>= startLine`） |
| `MarkdownBlockNode.items` | `readonly MarkdownListItemNode[] \| undefined` | 仅 `kind === 'list'` 时存在，对应 `<ul>`/`<ol>` 的直接 `<li>` 子节点 |
| `MarkdownBlockNode.rows` | `readonly MarkdownLineSpan[] \| undefined` | 仅 `kind === 'table'` 时存在，第 0 项为 `<thead> tr`，其余为 `<tbody> tr` |
| `MarkdownBlockNode.codeContentStartLine` | `number \| undefined` | 仅 `kind === 'code'` 时存在，围栏内容首行的 1-based 源码行号 |
| `MarkdownBlockNode.codeLineCount` | `number \| undefined` | 仅 `kind === 'code'` 时存在，围栏内容总行数（`>= 0`） |
| `MarkdownBlockNode.children` | `readonly MarkdownBlockNode[] \| undefined` | 仅 `kind === 'blockquote'` 或列表项内部存在 |
| `MarkdownLineTarget.kind` | `'frontmatter' \| 'block'` | 命中 frontmatter 卡片或正文块路径 |
| `MarkdownLineTarget.steps` | `readonly MarkdownDomStep[]` | 仅 `kind === 'block'` 时存在，依次描述从 `MarkdownText` 根向下定位的索引步骤（`block` / `list-item` / `table-row` / `code-line`） |
| `MarkdownLineTarget.resolvedLine` | `number` | 实际匹配到的 1-based 行号（供标记与测试断言） |
