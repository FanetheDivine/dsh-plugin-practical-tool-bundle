# Data Model: Markdown 行引用保留已打开标签页格式

## Entities

### `LineNavigationInput`

`src/client/sidebar-file-tools/line-navigation.ts` 中单次渲染周期传入 `LineNavigationTracker.plan` 的导航快照：

| Field | Type | Validation / Notes |
| --- | --- | --- |
| `key` | `string` | 非空稳定导航键，由 `resolveNavigationKey` 生成 |
| `revision` | `number \| undefined` | 宿主 `tab.navigation.revision`，缺省时走 `fallbackLine` 降级去重 |
| `rawLine` | `unknown` | 宿主 `tab.navigation.params.line` 原始值 |
| `draftLoaded` | `boolean` | 正文是否已加载就绪 |
| `draftFailed` | `boolean` | 正文加载是否失败且无可用回退文本 |
| `editorReady` | `boolean` | CodeMirror 编辑器实例是否已挂载 |
| `previewDraft` | `boolean` | 当前是否处于未保存草稿渲染预览态 |
| `preservePreview` | `boolean \| undefined` | 为 `true` 时在 `previewDraft: true` 下跳过 `exit-preview` 并仅依赖 `draftLoaded` 规划 `wait` 或 `reveal`；缺省或 `false` 时返回 `exit-preview` |

## State Transitions

```text
previewDraft = true:
  preservePreview = true  -> !draftLoaded => wait | draftLoaded => reveal (渲染容器内定位)
  preservePreview != true -> exit-preview -> 下一渲染周期以 previewDraft = false 进入源码定位

previewDraft = false:
  (!draftLoaded || !editorReady) => wait | ready => reveal (CodeMirror 编辑器内定位)
```
