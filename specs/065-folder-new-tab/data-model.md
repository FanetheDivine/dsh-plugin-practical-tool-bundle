# Data Model: 文件夹在新 Tab 打开

## 目录行来源状态

模块级瞬时状态，不入持久化：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `pathKey` | `string \| undefined` | 最近一次打开目录右键菜单的目标目录规范化比对键；来源不是目录行时为 `undefined` |

- 在文档捕获阶段由 `contextmenu` 与 `keydown`（`ContextMenu`、`Shift+F10`）更新。
- 菜单 `resolve` 仅在 `pathKey` 与 target 路径比对键一致时返回「在新tab打开」。
- 功能行停用或卸载时清空，并移除事件监听。

## 目录浏览目标

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `sessionId` | `string` | 触发操作的右侧栏会话 |
| `dir` | `string` | 目标文件夹规范化绝对路径；工作区根目录不作为目标 |

## 已有目录浏览 Tab 判定

| 输入 | 读取方式 |
| --- | --- |
| `sidebarRight.tabsIn(sessionId)` | 筛选 `kind === 'dsh-sft-dir-browser'` 的 Tab |
| Tab 目标目录 | `tab.params.dir`（测试与兼容）或 `sidebarRight.tabDomain.occurrence(sessionId, tab).navigation.getSnapshot().params.dir`（宿主运行时） |
| 匹配规则 | `pathCompareKey(tabDir) === pathCompareKey(targetDir)` |

- 命中：调用 `sidebarRight.focus(tab.id)`，不新增 Tab。
- 未命中：校验目标后调用 `sidebarRight.openTabIn(sessionId, 'dsh-sft-dir-browser', { params: { dir } })`；缺少 `openTabIn` 时回退 `openTab`。
