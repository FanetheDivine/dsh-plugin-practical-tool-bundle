# Data Model: 右侧文件栏文件操作与路径跳转

## 1. FileTreeEntry（目录浏览条目）

用于任意目录浏览路由（`GET /ops/list`）及前端传入原生 `sidebar.files.tree` 工厂的数据结构。

| Field | Type | Validation / Rules |
| --- | --- | --- |
| `name` | `string` | 目录内原始条目名，非空 |
| `path` | `string` | 规范化绝对路径，统一使用 `/` 分隔（用于树节点键与 `data-files-path`） |
| `type` | `'file' \| 'directory' \| 'other'` | 常规文件与指向文件的有效软链接归为 `file`，目录与指向目录的有效软链接归为 `directory`，悬空软链接或特殊文件归为 `other` |
| `isSymlink` | `boolean` | 由 `lstat().isSymbolicLink()` 判定，用于区分软链接条目 |
| `hidden` | `boolean` | 以 `.` 开头时为 `true`，供原生 `FileTree` 与既有隐藏项样式协同 |

## 2. NestedCreationPath（多级创建路径）

| Field | Type | Validation / Rules |
| --- | --- | --- |
| `parentPath` | `string` | 触发新建时的基准目录绝对路径，必须存在且为目录 |
| `relativePath` | `string` | 用户原始输入；允许单级（`a.ts`）或多级（`/a/b/c.ts`、`a\b\c`） |
| `kind` | `'file' \| 'directory'` | 创建类型；`file` 禁止结尾斜杠，`directory` 自动忽略结尾斜杠 |
| `segments` | `readonly string[]` | 规范化后的路径段数组：去除前导 `/`、将 `\` 转为 `/`、过滤连续斜杠；每段禁止空串、`.`、`..`、NUL、ASCII 控制字符、`<>:"\|?*`、结尾点/空格及 Windows 保留设备名（`CON`/`PRN`/`AUX`/`NUL`/`COM1-9`/`LPT1-9`） |

## 3. PathBarResolution（路径栏解析结果）

| Field | Type | Validation / Rules |
| --- | --- | --- |
| `input` | `string` | 用户在 `[data-files-path]` 或 `[data-textpreview-path]` 输入的原始文本 |
| `baseDir` | `string` | 相对路径解析基准（当前浏览根或会话 `cwd`） |
| `absolutePath` | `string` | 规范化后的绝对路径（Windows 下 `/c/xx` 映射为 `C:/xx`） |
| `kind` | `'file' \| 'directory'` | 由 `stat`（跟随软链接）判定；不存在或不可读返回结构化错误 |
| `insideWorkspace` | `boolean` | 是否位于当前会话 `cwd` 之内 |
| `workspaceRoot` | `string \| undefined` | 当前会话的工作区根目录 |

## 4. FileClipboardState（前端模块级文件剪贴板状态）

| Field | Type | Validation / Rules |
| --- | --- | --- |
| `mode` | `'copy' \| 'cut'` | 复制可重复粘贴；剪切在成功粘贴后自动清空 |
| `sessionId` | `string` | 发起复制/剪切时的会话标识 |
| `paths` | `readonly string[]` | 源条目绝对路径列表，非空 |
| `osSnapshot` | `readonly string[]` | 复制/剪切时刻的宿主系统剪贴板文件路径快照，用于粘贴时判断外部系统剪贴板是否发生了更新 |
| `updatedAt` | `number` | 时间戳（毫秒） |

### State Transitions

```text
[Empty] --(Copy / Cut)--> [Loaded(mode, paths, osSnapshot)]
[Loaded(copy)] --(Paste success)--> [Loaded(copy)]   (保留可重复粘贴)
[Loaded(cut)]  --(Paste success)--> [Empty]          (单次移动后清空)
[Loaded(*)]    --(Source deleted or feature disabled)--> [Empty]
```

## 5. InlineTreeEditSession（行内重命名 / 新建编辑态）

| Field | Type | Validation / Rules |
| --- | --- | --- |
| `mode` | `'rename' \| 'create-file' \| 'create-dir'` | 当前行内输入模式 |
| `sessionId` | `string` | 所属会话，防止跨会话回调串位 |
| `targetPath` | `string` | 重命名时为条目绝对路径；新建时为基准目录绝对路径 |
| `entryKind` | `'file' \| 'directory'` | 用于重命名时默认选中不含扩展名的文件名主干 |
| `initialValue` | `string` | 重命名时为原名称，新建时为空字符串 |
| `submitting` | `boolean` | 防止 Enter 与 blur 重复提交 |

### State Transitions

```text
[Idle] --(ContextMenu or F2)--> [Editing]
[Editing] --(Escape / empty blur)--> [Idle]
[Editing] --(Enter / non-empty changed blur)--> [Submitting]
[Submitting] --(API ok)--> [Idle] + refreshTree + (rename -> syncTabsAndDrafts)
[Submitting] --(API error)--> [Editing] + notify(error)
```

## 6. TabMigrationMapping（重命名与剪切移动的 Tab/草稿映射）

| Field | Type | Validation / Rules |
| --- | --- | --- |
| `sourcePath` | `string` | 变更前的绝对路径（文件或目录） |
| `destPath` | `string` | 变更后的绝对路径（文件或目录） |
| `affectedDraftAddresses` | `readonly string[]` | `sidebarDraftStore` 中绝对路径等于 `sourcePath` 或位于 `${sourcePath}/` 下的全部草稿与 Diff 地址 |
| `affectedTabIds` | `readonly string[]` | `sidebarRight.tabsIn(sessionId)` 中绑定上述路径的已打开 Tab 列表 |

## 7. BrowseRootSession（目录浏览扩展 Tab 参数）

| Field | Type | Validation / Rules |
| --- | --- | --- |
| `tabKind` | `'dsh-sft-dir-browser'` | 扩展 Tab 标识，通过 `sidebarRightTabs.register` 注册 |
| `dir` | `string` | 当前浏览根目录绝对路径（保存在 Tab `params.dir`） |
| `expanded` | `readonly string[]` | 当前展开的子目录绝对路径列表 |
| `levels` | `Record<string, DirLevelState>` | 各已加载目录的条目列表与加载/错误状态 |
