# Data Model: 限定右侧文件树上下文菜单作用域

## FileTreeMenuSource

捕获阶段记录的最近一次上下文菜单触发来源；未命中右侧文件树有效目标时为 `undefined`。

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `kind` | `'file-row' \| 'directory-row' \| 'tree-root'` | 必填 | 触发来源分类：`file-row` 为文件树文件行，`directory-row` 为文件树目录行，`tree-root` 为文件页/目录浏览页根目录路径栏（含空白区域转发） |
| `pathKey` | `string` | 必填，非空；经 `pathCompareKey(normalizePosixPath(...))` 规范化 | 来源节点对应的规范化路径比较键 |

## DOM 来源解析规则（`resolveFileTreeMenuSource`）

| 条件 | 结果 |
| --- | --- |
| 目标非元素节点，或位于 `[data-dsh-sft-inline-host]` / `[data-dsh-sft-path-edit]` 内 | `undefined` |
| 命中 `li[data-files-entry="file"][data-files-path]` 且属性路径非空 | `{ kind: 'file-row', pathKey }` |
| 命中 `li[data-files-entry="directory"][data-files-path]` 且属性路径非空 | `{ kind: 'directory-row', pathKey }` |
| 命中 `[data-files-path]:not([data-files-entry])` 且位于 `[data-files-page], [data-dsh-sft-dir-page]` 内，且可读取非空根目录路径 | `{ kind: 'tree-root', pathKey }` |
| 其他元素（含 `.GRA1Wq_fileMention.GRA1Wq_fileLink`、工具行、交付物、`[data-textpreview-path]`） | `undefined` |

## 来源匹配规则（`isFileTreeMenuSourceMatch` / `isDirectoryRowMenuSourceMatch`）

设 `targetKey = pathCompareKey(targetPath)`：

| `entryKind` | `source` | `isFileTreeMenuSourceMatch` | `isDirectoryRowMenuSourceMatch` |
| --- | --- | --- | --- |
| 任意 | `undefined` | `false` | `false` |
| `'file'` | `file-row` 且 `source.pathKey === targetKey` | `true` | `false` |
| `'file'` | 其他情况 | `false` | `false` |
| `'directory'` | `directory-row` 且 `source.pathKey === targetKey` | `true` | `true` |
| `'directory'` | `tree-root` 且 `source.pathKey === targetKey` | `true` | `false` |
| `'directory'` | 其他情况 | `false` | `false` |

## 状态转换

1. 用户执行鼠标右键或按键（`ContextMenu` / `Shift+F10`）：文档捕获阶段监听器立即将 `activeFileTreeMenuSource` 更新为 `resolveFileTreeMenuSource(...)` 的结果（非文件树元素直接覆写为 `undefined`）。
2. 若右击位于 `[data-files-body]` 空白区域，`file-shortcuts.ts` 停止原事件传播并向 `rootTrigger` 派发合成 `contextmenu`；捕获阶段监听器处理该合成事件并将 `activeFileTreeMenuSource` 设为 `{ kind: 'tree-root', pathKey }`。
3. 宿主 React `getTriggerProps` 在冒泡阶段调用 `contextMenus.open(target, point)` 并同步触发 `resolve(target, signal)`；`resolve` 读取当前来源并按上表过滤返回动作列表。
4. 功能行停用或卸载时，注销捕获阶段监听器并将 `activeFileTreeMenuSource` 重置为 `undefined`。
