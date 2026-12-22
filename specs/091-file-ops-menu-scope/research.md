# Research: 限定右侧文件树上下文菜单作用域

## Repository Findings

- `src/client/sidebar-file-tools/context-menu.tsx` 通过宿主 `ctx.contextMenus.register` 全局注册 `FILE_OPS_DIR_MENU_ID`（`target: 'directory'`）与 `FILE_OPS_FILE_MENU_ID`（`target: 'file'`）；当前 `buildActions` 仅对 `open-in-new-tab` 检查目录行来源，其余「新建文件」「新建文件夹」「复制」「粘贴」「重命名」「删除」菜单项无条件返回，导致对话区或其他非文件树表面的 `file`/`directory` 右键菜单也出现这些文件树管理操作。
- `src/client/sidebar-file-tools/folder-open.ts` 已在文档捕获阶段监听 `contextmenu` 与 `keydown`（`ContextMenu`、`Shift+F10`），仅记录 `li[data-files-entry="directory"][data-files-path]`（排除 `[data-dsh-sft-inline-host]`）作为 `open-in-new-tab` 的来源过滤依据。
- `src/client/sidebar-file-tools/file-shortcuts.ts` 在 `[data-files-body]` 下方空白区域拦截 `contextmenu`，停止传播后向所属 `[data-files-page]` 或 `[data-dsh-sft-dir-page]` 内的 `[data-files-path]:not([data-files-entry])` 派发合成 `contextmenu` 事件以弹出根目录菜单。
- `src/client/sidebar-file-tools/dir-browser-tab.tsx` 的目录浏览扩展 Tab 渲染 `[data-files-page][data-dsh-sft-dir-page]`，顶部提供带 `data-files-path` 的 `PathLabel` 根目录触发器，主体复用 `sidebar.files.tree` 工厂渲染 `li[data-files-entry][data-files-path]` 条目行。
- `specs/052-sidebar-file-ops/spec.md`（FR-003、FR-007、FR-013、FR-015）将文件操作上下文菜单入口明确限定在右侧文件树的目录行、文件行、根目录路径栏与文件树下方空白区域。
- DSH `0.3.0-rc.2` 宿主中，`file` 与 `directory` 目标家族被多处非文件树界面共用：模型输出 Markdown 渲染的文件链接（`<button class="GRA1Wq_fileMention GRA1Wq_fileLink">`）、消息末尾文件提及、工具调用行、交付物列表、引用芯片及文档预览顶栏路径标签（`[data-textpreview-path]`）；右侧文件树内，`FileTree` 将 `rowTriggerProps` 绑定在 `li[data-files-entry="file" | "directory"][data-files-path]` 内的操作按钮上，`FilesBody` 将根目录 `directory` 触发器绑定在 `[data-files-page]` 内的 `[data-files-path]:not([data-files-entry])` 上。
- 宿主 `dsh-client-ui-context-menu` 在 `onContextMenu` 与 `onKeyDown` 冒泡触发 `contextMenus.open(target, point)` 时同步调用 `registry.resolve(target)`，捕获阶段监听器先于 React 触发处理器执行。
- `tests/client-sidebar-file-ops.test.ts` 测试 `installFileOpsContextMenu` 菜单动作过滤；`docs/how-it-works.md` 与 `docs/known-risks.md` 记录右侧文件树右键菜单与宿主 DOM 约定风险。

## Technical Decisions

### Decision 1: 统一捕获阶段文件树菜单来源跟踪

- **Decision**: 将 `folder-open.ts` 中现有的目录行捕获阶段来源跟踪扩展为统一的文件树菜单来源跟踪（`FileTreeMenuSource`），在 `contextmenu` 与 `keydown`（`ContextMenu`、`Shift+F10`）捕获阶段识别三类有效来源：`file-row`（`li[data-files-entry="file"][data-files-path]`）、`directory-row`（`li[data-files-entry="directory"][data-files-path]`）与 `tree-root`（`[data-files-page], [data-dsh-sft-dir-page]` 内的 `[data-files-path]:not([data-files-entry])`），并排除 `[data-dsh-sft-inline-host]` 与 `[data-dsh-sft-path-edit]`；任意其他触发元素将当前来源重置为 `undefined`。
- **Rationale**: 宿主 `ctx.contextMenus` 的 `resolve` 入参不含触发元素，捕获阶段先于宿主 React `getTriggerProps` 运行，每次手势实时覆盖状态，可同时覆盖右键点击、键盘菜单键与空白区域转发，并彻底屏蔽 Markdown 文件链接、工具调用行、交付物、引用芯片与文档预览路径栏（含同路径文件）。
- **Alternatives considered**: 仅检查 `target.paneId !== undefined` 无法排除文档预览路径栏 `[data-textpreview-path]`（同样携带 `paneId`）且会把未传 `paneId` 的目录浏览 Tab 文件行排除在外；在 CSS 或消息区拦截 `contextmenu` 会破坏宿主原生「复制路径」「在文件中打开」等自带菜单。

### Decision 2: 纯函数来源匹配与可注入来源读取

- **Decision**: 抽取纯函数 `isFileTreeMenuSourceMatch(source, entryKind, targetPath)` 与 `isDirectoryRowMenuSourceMatch(source, targetPath)`，并在 `buildFileOpsMenuActions` 与 `installFileOpsContextMenu` 的可选 `options.getMenuSource` 中接入；默认读取模块级捕获来源，纯 Node 单测通过显式 `getMenuSource` 与纯函数输入覆盖全部匹配与拒绝分支。
- **Rationale**: 纯函数逻辑不依赖 DOM，可在纯 Node 环境下确定性测试且遵循宪章原则 II（禁止假 DOM）；生产环境默认读取捕获阶段跟踪到的实时来源。
- **Alternatives considered**: 仅在测试中构造假 `document` 与伪造 `.closest()` 违反宪章原则 II；仅靠 `typeof document === 'undefined'` 跳过校验会导致 `buildFileOpsMenuActions` 的过滤逻辑本身无法在 `test:code` 中验证。
