# Research: 文件夹在新 Tab 打开

## 宿主菜单来源区分

- 决策：右键菜单的目录贡献同时服务目录行、文件页顶部路径标签与文件树空白区域。插件在文档捕获阶段记录最近一次打开目录菜单的 DOM 来源，`resolve` 仅在来源为 `li[data-files-entry="directory"][data-files-path]` 且路径一致时返回「在新tab打开」。
- 理由：宿主 `ctx.contextMenus` 的 `directory` 目标不带来源字段，DOM 行标记能区分目录行与路径标签。
- 备选：仅按 `isWorkspaceRootPath` 过滤，无法排除目录浏览 Tab 顶栏路径标签；读取 `ctx.contextMenus.opener` 无法反向定位元素。

## 文件夹行交互

- 决策：在文档捕获阶段监听 `click`，命中目录行主操作按钮且带 Ctrl/Cmd 时阻止默认行为与冒泡，调用打开逻辑；普通点击继续由宿主按钮切换展开状态。
- 理由：宿主目录行的 `onClick` 绑定在主操作 `<button>` 上，捕获阶段先于宿主 React 冒泡处理器。
- 备选：拦截 `mousedown` 无法覆盖键盘或手势合成点击；覆盖整行会与行尾附件区域冲突。

## 目录浏览 Tab 去重与聚焦

- 决策：按当前会话 `sidebarRight.tabsIn` 遍历 `dsh-sft-dir-browser` Tab，从 Tab 记录的 `params.dir` 与 `sidebarRight.tabDomain.occurrence(...).navigation.getSnapshot().params.dir` 读取目标目录。命中同目录时调用 `sidebarRight.focus(tabId)`，未命中时经 `openTabIn(sessionId, 'dsh-sft-dir-browser', { params: { dir } })` 打开新 Tab。
- 理由：宿主 `tabsIn` 返回布局记录，导航参数保存在 Tab occurrence 的 navigation 中；`multiple: true` 的目录浏览 Tab 每次打开生成新标识。
- 备选：仅读取 `tab.params.dir` 在真实宿主上取不到参数，会导致无法去重。

## 目标校验

- 决策：未命中已有 Tab 时先调用现有 `/ops/resolve` 校验路径，失败时通过宿主导航提示 `formatOpsError` 本地化错误且不打开 Tab。
- 理由：满足目标已删除或不可访问时的错误提示要求，复用既有错误码映射。
- 备选：直接打开目录浏览 Tab，失败时页内展示错误并改变当前界面，不符合保持当前界面不变的要求。

## 退出与清理

- 决策：菜单贡献、图标、菜单来源事件监听与 Ctrl/Cmd 点击监听全部通过插件 `ctx.effect` 返回的清理函数释放；模块级来源状态在清理时清空。
- 理由：符合功能行热装卸约束。
- 备选：无。
