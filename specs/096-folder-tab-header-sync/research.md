# Research: 插件文件夹 Tab 与原生文件 Tab 顶部路径栏能力同步及 Ctrl+F 搜索

## Repository Findings

### 插件现状

- 目录浏览扩展 Tab 定义位于 `src/client/sidebar-file-tools/dir-browser-tab.tsx`，Tab kind 为 `dsh-sft-dir-browser`，根节点带有 `data-files-page=""`、`data-dsh-sft-dir-page="true"` 与 `data-dsh-sft-dir-root={dir}`。
- 当前目录浏览 Tab 顶栏包含 `PathLabel`（带 `data-files-path=""`）、返回工作区按钮（`data-dsh-sft-dir-home="true"`）与刷新按钮（`data-dsh-sft-dir-reload="true"`），缺少搜索能力与外部应用打开能力。
- 顶部路径栏常驻输入增强位于 `src/client/sidebar-file-tools/path-bar-edit.tsx`，通过选择器 `[data-files-path]:not([data-files-entry]), [data-textpreview-path]` 同时覆盖原生 `files` Tab、插件文件夹 Tab 与文档预览 Tab。
- 文件树快捷键控制器位于 `src/client/sidebar-file-tools/file-shortcuts.ts`，当前支持 `F2`、`Delete`、`Ctrl/Cmd+C`、`Ctrl/Cmd+V` 与 `Ctrl/Cmd+左键` 在新 Tab 打开文件夹，尚未处理 `Ctrl/Cmd+F`。
- 宿主后端文件操作路由位于 `src/sidebar-file-tools/index.ts` 与 `src/sidebar-file-tools/file-ops.ts`，路由常量定义在 `src/rows.ts` 的 `SIDEBAR_FILE_TOOLS_OPS_PATHS`，当前提供 `rename`、`create`、`delete`、`resolve`、`list`、`clipboard`、`paste`，尚无任意目录搜索路由。
- 前端字典位于 `src/client/locales.ts`，中文字典 `zh` 是键集事实源，英文字典 `en` 与其保持键集一致。
- 隐藏文件默认开启同步位于 `src/client/sidebar-file-tools/hidden-files.ts`，通过 `ctx.slots.entries('sidebar.right.pane.tab')` 读取宿主 `setSearchPreferences` 同步工作区 `showHidden` 偏好。
- 编辑器内查找由 `src/client/sidebar-file-tools/editor-engine.ts` 中的 CodeMirror `searchKeymap` 处理，焦点位于 `.cm-editor` 内时 `Ctrl/Cmd+F` 归属编辑器。

### DSH 0.3.0-rc.2 原生实现事实

- `@deepseek-ai/dsh-client-ui-sidebar-files`（`src/client/FilesBody.tsx`、`FilesBody.module.css`）：
  - 原生 `files` Tab 顶栏按顺序渲染 `PathLabel`、刷新按钮（`data-files-reload`、`IconRefreshOutlineRegular`）、搜索切换按钮（`data-files-search-toggle`、`aria-expanded`、`IconSearchOutlineRegular`）以及外部操作容器（渲染 `sidebar.right.tab.files.actions` 动态槽位，传入 `{ absolutePath: cwd }`）。
  - 顶栏高度 `38px`，按钮尺寸 `28px × 28px`，图标尺寸 `15px × 15px`，展开态或悬停态应用 `--dsw-alias-label-primary` 与 `--dsw-alias-interactive-bg-hover`。
  - 刷新触发根目录与已展开子目录重读；存在搜索词时同步重跑搜索。
- `@deepseek-ai/dsh-client-ui-sidebar-files`（`src/client/FileNavigator.tsx`、`SearchSettings.tsx`、`FileTree.tsx`、`search-preferences.ts`、`search-tree.ts`）：
  - 搜索栏位于文件树上方（高度 `42px`），由左到右包含搜索设置按钮（打开含 `respectGitignore` 与排除路径规则的弹窗）、搜索输入框（`data-files-search`）、隐藏项显隐切换按钮（`data-files-show-hidden`）与有输入时的清空按钮（`data-files-search-clear`）。
  - 搜索为递归文件名与相对路径大小写不敏感子串匹配；不含 `/` 时匹配条目名，含 `/` 时匹配 `/` 拼接的相对路径。
  - 搜索结果展示结果计数与进行中状态点，复用 `sidebar.files.tree` 工厂渲染所有祖先默认展开的搜索结果树，并通过 `highlight` 标亮匹配片段；空结果、截断、不完整与失败重试均有对应提示行。
  - 收起搜索栏时保留当前搜索词与搜索结果；按 `Escape` 在设置弹窗内关闭弹窗，在搜索态下清空搜索词；方向键在搜索框与结果行间移动焦点。
  - 搜索偏好按归一化根目录键保存在 `localStorage` 的 `dsh.sidebar-files.workspace-search.v1` 中。
- `@deepseek-ai/dsh-api-workspace-files`（`src/index.ts`、`src/search.ts`）：
  - 宿主原生 `workspaceFiles.search` 仅绑定会话工作区根目录，调用方无法传入任意子目录或工作区外目录。
- `@deepseek-ai/dsh-client-ui-open-in-app` 与 `@deepseek-ai/dsh-host-open-in-app`：
  - 宿主在 `sidebar.right.tab.files.actions` 槽位注册 `OpenInAppAction`，呈现 `24px` 紧凑拆分按钮：左侧使用默认应用打开目录，多应用时右侧提供下拉菜单选择其他应用并记忆选择到 `localStorage` 的 `dsh.open-in-app.choice`；无可用应用时隐藏整个控件。
  - 目录打开依赖宿主 HTTP 路由 `GET open-in-app/apps`、`GET open-in-app/icon/<id>` 与 `POST open-in-app/open`。
  - `POST open-in-app/open` 校验应用 ID、绝对路径与目录类型，对工作区内外任意可读绝对目录均开放。
- `@deepseek-ai/dsh-client-ui-slots`：
  - 动态槽位强制单一声明者约束，插件无法重复声明或跨声明者直接渲染 `sidebar.right.tab.files.actions`。
- `@deepseek-ai/dsh-client-shortcuts` 与 `@deepseek-ai/dsh-client-ui-sidebar-documentpreview`：
  - 原生 `files` Tab 未绑定 `Ctrl/Cmd+F`。
  - Web 端 `ctx.shortcuts.register` 不允许注册单修饰符 `Primary+KeyF`；宿主文档预览组件采用容器局部键盘拦截实现 `Ctrl/Cmd+F`。

### 宪章约束

- 原则 II：纯逻辑函数必须通过 `pnpm test:code` 覆盖正常路径与边界条件，禁止假 DOM 与自指测试；涉及前端交互、DOM 与前后端 HTTP 通信的变更必须执行四重隔离实机测试。
- 原则 III：用户可见行为变化同步更新 `README.md`、`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md` 与 `src/client/locales.ts`。
- 原则 IV：交付前通过 `pnpm format && pnpm run full-check`。
- 原则 V：跟踪文件仅包含公网 URL 与仓库内相对路径。
- 原则 VI：前端界面优先复用 `@deepseek-ai/dsh-client-ui-primitives` 组件、图标与 `--dsw-*` 主题令牌，对齐 DSH 原生视觉与交互风格。
