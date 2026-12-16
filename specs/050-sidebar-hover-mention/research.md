# Research: 右侧文件树悬停 @ 添加到对话

## Research Findings

### 宿主文件树结构

- 宿主 `dsh-client-ui-sidebar-files` 的 `FileTree` 为每个条目渲染 `li[data-files-entry="file"|"directory"][data-files-path]`，行容器为首个 `div`，内部包含主操作按钮与 `div.accessory`。
- `data-files-path` 是宿主文件树的绝对路径；文件页、预览旁导航树与搜索结果树复用同一 `FileTree` Factory。
- 文件树位于 `[data-sidebar-right-session]` 容器内，可直接读取所属会话 id。
- `FileTree` 声明了局部 `accessory` slot，但该局部组件只由调用 `renderFactorySlot('sidebar.files.tree', ...)` 的宿主 `FileNavigator` 选择；外部插件无法为该调用注入局部组件，覆盖整个 Factory 会破坏宿主行为。

**决策**: 采用与现有 `hidden-files.ts` 一致的 DOM 增强控制器，在行容器末尾追加按钮并用 `MutationObserver` 在宿主重渲染后补齐。

**备选方案**: 替换 `sidebar.files.tree` Factory。否决原因：需要重写整个宿主文件树且与宿主升级强耦合。

### 宿主要求的引用写法

- 宿主 `@` 提及语法由 `@deepseek-ai/dsh-file-reference/grammar` 的 `formatFileMention` 定义：普通路径为 `@path`，含空白为 `@"path"`；文件夹在路径末尾带 `/`。
- 用户提及装饰规则要求文件夹引用以 `/` 结尾，带引号时必须闭合。
- 宿主原生右键「添加到对话」通过 `ctx.sessions.binding(sessionId)` 与 `ctx.conversation.input.for(binding.ctx)` 取得输入框，调用 `input.addReferences([reference])` 插入引用芯片，再调用 `input.focus()`。
- 原生文件引用芯片字段：`source: 'reference'`、`ref` 为提及文本、`label` 为路径末段、`appearance: 'file'`、`clipboardText` 与 `ref` 相同；宿主引用插入类型原生支持 `'folder'` 外观，文件夹可使用同一结构并把 `label` 设为末段加 `/`。
- `addReferences` 由宿主保留当前光标与选区，在光标处插入芯片且不替换选中文本；`canInsertReferences()` 判断当前是否可写。

**决策**: 在客户端内联实现与宿主一致的提及拼写规则，复用 `sessions` 与 `conversation` 服务调用 `canInsertReferences()`、`addReferences()` 与 `focus()`，不修改宿主右键菜单。

**备选方案**: 模拟点击宿主右键菜单或合成 DOM 事件。否决原因：无法保证光标与选区行为，且侵入宿主菜单。

### 按钮呈现与可见性

- Better Sidebar 的行末引用按钮使用宿主 `--dsw-*` 令牌与次级文字色，悬停时提高文字颜色。
- 用户确认按钮仅在鼠标悬停行时显示，不处理键盘聚焦与触屏常显。
- 为满足无布局跳动，按钮常驻行容器并保留宽度，通过 `visibility` 与 `opacity` 在行悬停时显示。
- 用户确认按钮文案为 `@`，按钮悬停仅改变文字颜色，无阴影与背景色块。

**决策**: 使用 `@` 文本按钮，按钮常驻 DOM 但仅 `li[data-files-entry] > div:hover` 时可见；按钮透明无边框无阴影，悬停仅切换文字颜色；样式使用宿主设计令牌并保持隐藏文件夹原有透明度规则。

**备选方案**: 每次悬停动态插入/移除按钮。否决原因：节点变动会增加与 React 重渲染冲突的概率并产生布局跳动。

### 不可用态与反馈

- 原生右键菜单在无法取得输入框或 `canInsertReferences()` 为假时禁用「添加到对话」。
- 本功能仅在悬停时显示按钮，进入行时与点击时都可调用 `canInsertReferences()` 刷新状态。
- 宿主输入框提供 `notify(level, text)` 显示操作反馈。

**决策**: 按钮进入行时与点击时同步禁用态；禁用时保留可见并显示本地化不可用提示；宿主拒绝写入时通过输入框提示失败并保持草稿不变。

**备选方案**: 不可用时隐藏按钮。否决原因：用户无法确认入口存在及不可用原因。

### 生命周期与宿主重渲染

- 现有 `installHiddenFilesEnhancement` 通过 `ctx.effect` 安装并在卸载时清理样式、属性与监听。
- React 可能重渲染行内容或替换节点，追加的按钮需要观察器重新补齐。

**决策**: 控制器提供幂等清理函数，移除全部按钮、样式、文档监听与 `MutationObserver`；观察器监听文件树相关属性与子节点变化，按需补齐或更新按钮。

**备选方案**: 只在安装时一次性注入。否决原因：文件页刷新、搜索切换、目录展开后新行会缺少按钮。

### 依赖策略

- 宿主前端模块表只包含冻结的平台种子；新增 `@deepseek-ai/*` 外部导入会增大平台依赖并可能导致产物加载失败。
- 本功能需要的提及拼写、路径末段与引用字段都是小型纯函数，宿主服务通过 `ctx.get` 动态读取。

**决策**: 不新增任何 `@deepseek-ai/*` 导入或依赖；在 `hover-mention.ts` 内实现纯函数并通过最小服务接口读取宿主输入框。

**备选方案**: 外部导入宿主路径与语法工具。否决原因：平台模块表未声明这些模块，且增加版本耦合。

## Open Questions

*无。*
