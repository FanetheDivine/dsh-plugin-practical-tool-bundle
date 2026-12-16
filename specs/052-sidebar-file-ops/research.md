# Phase 0 Research: 右侧文件栏文件操作与路径跳转

## 1. 宿主原生扩展点与组件复用

### Decision
全部前端交互直接复用 DSH 现有上下文菜单、平台基础组件与原生文件树工厂，保持最小界面侵入：

- 右键菜单通过 `ctx.contextMenus.register` 注册到 `file` 与 `directory` 目标，图标通过 `contextMenu.icon` 槽位注册并复用 `@deepseek-ai/dsh-client-ui-primitives` 图标组件。
- 操作提示通过 `ctx.contextMenus.notify(text, success)` 输出，复用宿主原生 Toast。
- 危险删除确认弹窗复用 `@deepseek-ai/dsh-client-ui-primitives` 的 `Modal`（`tone="warning"`）与 `Button`。
- 行内重命名、行内新建与上方路径栏编辑复用 `@deepseek-ai/dsh-client-ui-primitives` 的 `Input` 与 `FileTypeIcon` / `IconFolderCloseRegular`。
- 任意目录浏览视图复用宿主全局工厂 `renderFactorySlot('sidebar.files.tree', ...)`、`PathLabel`、`Tooltip` 与 `IconRefreshOutlineRegular`。

### Rationale
- 契合用户「对 DSH 原生 UI 保持最小改动，不写新组件，复用 DSH 组件」的明确约束。
- `@deepseek-ai/dsh-client-ui-primitives` 已列在 `tsdown.config.ts` 的 `PLATFORM_MODULES` 冻结表中，作为 external 共享宿主实例，不增大客户端打包体积且自动跟随宿主明暗主题与无障碍行为。
- 宿主 `FilesBody` 顶栏 `<PathLabel data-files-path />` 已绑定 `getTriggerProps({ kind: 'directory', value: { sessionId, path: cwd } })`，注册 `directory` 目标后根目录右键自动获得新建与粘贴入口。

### Alternatives Considered
- 自建独立浮层菜单、自建文件树或自建模态框：会与宿主视觉和快捷键冲突，且违背复用 DSH 组件的约束。

---

## 2. 任意路径打开与工作区外目录浏览机制

### Decision
- **文件打开**：使用宿主 `dsh-resource://file/session/<sessionId>/<path>` 地址并通过 `ctx.sidebarRight.openResourceIn(sessionId, address, { replaceTab })` 打开。经核查宿主 `dsh-api-workspace-files`，`workspaceFiles.stat` 与 `workspaceFiles.read` 仅执行 `lstat` 与 `stat`，支持读取会话工作区外的宿主可读文件。
- **目录浏览**：经核查宿主 `dsh-api-workspace-files`，`workspaceFiles.list` 与 `workspaceFiles.changes` 执行 `confine` 工作区边界检查，拒绝工作区外目录；同时原生 `FilesBody` 固定读取 `sessions.byId[sessionId]?.cwd`。因此：
  - 目标目录等于当前会话 `cwd` 时，直接切换或停留在原生 `files` Tab，完整保留原生搜索与自动监听。
  - 目标目录为其他有效目录（含工作区内子目录或工作区外目录）时，通过 `sidebarRightTabs` 注册轻量扩展 Tab（复用 `conflict-tabs.tsx` 的成熟模式），顶栏使用原生 `PathLabel`，主体通过 `renderFactorySlot('sidebar.files.tree', ...)` 渲染 DSH 原生 `FileTree`，目录列表由本包宿主路由 `GET /api/dsh-practical-tools/sidebar-file-tools/ops/list` 提供。

### Rationale
- 保留原生 `files` Tab 的全部内建能力（搜索、文件监听、忽略规则），不破坏宿主 React 协调。
- 任意目录浏览视图使用 DSH 原生 `FileTree` 渲染，使隐藏项淡化、悬停 `@` 提及、右键菜单、快捷键等所有文件树能力在工作区内外表现完全一致。

### Alternatives Considered
- 强行覆盖宿主 `files` Tab 实体：宿主 `FilesBody` 依赖私有 `store` 与 `injectFace`，直接覆盖会丢失原生文件搜索与自动刷新能力。
- 在 `[data-files-page]` DOM 内覆盖 React 容器：与宿主 `FilesBody` 协调冲突风险高，且难以在多面板分栏时保持独立状态。

---

## 3. 路径解析规范（相对路径、绝对路径与 `/c/xx` 格式）

### Decision
在宿主服务中实现纯函数 `resolvePathInput(input, baseDir, platform)`，严格覆盖三类格式：

1. **Linux 风格 Windows 路径（仅 `platform === 'win32'`）**：匹配 `/^\/([A-Za-z])(?:\/(.*))?$/`，映射为 `${drive.toUpperCase()}:/${rest ?? ''}`（兼容 `/c`、`/c/`、`/C/Users/...`）；非 Windows 平台保持原生 POSIX 绝对路径。
2. **标准绝对路径**：Windows 盘符路径（`C:\...`、`C:/...`）、UNC 路径（`\\server\share\...`、`//server/share/...`）与 POSIX 绝对路径（`/...`）。
3. **相对路径**：以 `baseDir`（当前浏览根或会话 `cwd`）为基准通过 `path.resolve(baseDir, trimmed)` 解析。

### Rationale
- 严格遵循规格范围，不引入 `~`、`file://`、引号去壳或 `:line` 解析，语义简单可预测且易于单元测试覆盖 Windows 与 POSIX 双平台分支。

### Alternatives Considered
- 仅在前端做字符串拼接解析：前端无法可靠知晓宿主操作系统平台（远程浏览器可能跨平台访问宿主）与真实符号链接目标，放在宿主侧解析并 `stat` 一步到位更准确。

---

## 4. 宿主文件系统操作语义与安全边界

### Decision
新建 `src/sidebar-file-tools/file-ops.ts` 提供原子化文件系统操作，统一基于 `node:fs/promises` 实现，并与现有 `file-io.ts` 共享会话作用域（`workspaceFiles.scopeOf`）解析能力：

- **工作区根目录保护**：通过 `lstat(target, { bigint: true })` 与 `lstat(workspaceRoot, { bigint: true })` 比较 `dev + ino`，结合规范化路径兜底，严禁对工作区根目录执行重命名或删除。
- **软链接安全**：重命名与删除均先调用 `lstat`。软链接重命名仅改链接名；软链接删除调用 `unlink`，不进入目标目录；复制软链接调用 `readlink` + `symlink` 保持链接属性且防止循环递归。
- **仅大小写重命名**：在大小写不敏感文件系统上，若原路径与新路径仅大小写不同（同 `dev + ino`），通过临时中转文件名执行两步 `rename`；Windows 上对短暂 `EPERM`/`EBUSY` 重试（最多 3 次指数退避）。
- **原子新建与防覆盖**：单级与 `/xx/xx` 多级路径先忽略前导 `/`、统一分隔符、校验每段（拦截空段、`..`、`.`、NUL、控制字符、Windows 非法字符 `< > : " | ? *`、保留设备名与结尾点/空格），然后 `mkdir(parent, { recursive: true })`；文件用 `open(target, 'wx')` 原子创建空文件，目录用 `mkdir(target)` 拒绝已存在目标。
- **安全复制与移动**：
  - 粘贴前校验目标目录不等于任一源目录且不是其子目录（同时比对真实路径 `realpath` 防软链接绕过），防止无限递归。
  - 同名冲突自动生成不重名副本：文件保留扩展名（`foo copy.ts`、`foo copy 2.ts`；点文件 `.env` 为 `.env copy`），文件夹为 `dir copy`、`dir copy 2`。
  - 文件复制采用同目录隐藏临时文件写入后原子 `rename`，失败时清理临时文件避免残缺文件。
  - 剪切移动优先 `rename`，跨盘符遇到 `EXDEV` 时自动降级为复制 + 移除源。

### Rationale
- 直接解决 Windows 大小写重命名、文件锁抖动、软链接误删目标、部分写入残留和循环粘贴等高频真实故障。
- 复用 Node.js 内置 `node:fs/promises`，零新增第三方运行时依赖。

### Alternatives Considered
- 通过宿主 `ctx.fs` 全部实现：宿主 `ctx.fs` 仅暴露文本读写与 `stat`/`resolve`，未提供 `rename`/`mkdir`/`unlink`/`rm`/`symlink`/`readdir` 全套接口。

---

## 5. 系统剪贴板文件/文件夹读取与来源优先级

### Decision
- **宿主本机剪贴板读取（零第三方原生依赖）**：通过 `node:child_process` 的 `execFile`（禁用 shell 拼接）按宿主平台读取操作系统剪贴板文件路径列表：
  - `win32`：`powershell.exe -NoProfile -NonInteractive -STA -Command ...` 读取 `[System.Windows.Forms.Clipboard]::GetFileDropList()` 并以 UTF-8 JSON 输出。
  - `darwin`：`osascript` 解析剪贴板 `POSIX path` 列表。
  - `linux`：优先 `wl-paste --type text/uri-list`，其次 `xclip -o -selection clipboard -t text/uri-list`，解析 `file://` URI 为本地路径。
  - 全平台设置 3 秒超时与失败降级，不影响应用内粘贴。
- **应用内复制/剪切 vs 系统剪贴板优先级**：
  - 客户端在执行文件树内「复制」或「剪切」时，异步记录一次当前系统剪贴板文件列表快照 `osSnapshot`。
  - 执行粘贴时：若浏览器 `paste` 事件包含非空 `clipboardData.files` 且宿主本机剪贴板无路径（典型远程浏览器场景），走浏览器文件上传降级；否则优先比对当前宿主系统剪贴板列表与 `osSnapshot`——若系统剪贴板有新增/变化的文件路径则粘贴系统剪贴板内容，否则粘贴应用内剪贴板内容；若应用内剪贴板为空则直接使用系统剪贴板。
  - 「剪切」粘贴成功后自动清空应用内剪贴板；「复制」粘贴成功后保留以便多次粘贴。

### Rationale
- 无需引入 C++/N-API 原生依赖，保证插件保持纯 JS 分发与跨 Node/Electron 版本兼容。
- `osSnapshot` 比对机制确保「先在系统资源管理器复制旧文件，再在文件树内复制/剪切新文件」与「先在文件树内复制，再切到资源管理器复制新文件」两种交替工作流都严格命中用户最近一次操作。

### Alternatives Considered
- 引入原生剪贴板 npm 包：破坏纯 JS 打包和跨平台安装体验。
- 固定写死始终优先应用内或始终优先系统剪贴板：会在交替使用外部资源管理器与文件树内复制时粘贴出过期的旧内容。

---

## 6. 已打开 Tab 与未保存草稿同步策略

### Decision
- 扩展现有 `sidebarDraftStore`（`src/client/sidebar-file-tools/draft-store.ts`），新增：
  - `migratePathPrefix(sessionId, cwd, oldAbsPath, newAbsPath)`：原子迁移匹配的草稿与 Diff 记录键值，更新 `address`、`path`、`basename` 并保留 `draftText`、`baseVersion`、`userEdited` 等全部未保存状态。
  - 辅助函数 `resolveTabAbsolutePath(tab, cwd)`：将 `dsh-resource://file/session/...` 与 `dsh-resource://file/absolute/...` Tab 地址统一解析为可比对的绝对路径。
- **重命名 / 剪切移动完成后**：先调用 `sidebarDraftStore.migratePathPrefix(...)`，再遍历 `sidebarRight.tabsIn(sessionId)` 对每个受影响 Tab 调用 `sidebarRight.openResourceIn(sessionId, nextAddress, { replaceTab: tab.id, paneId: tab.paneId })` 原地替换。
- **删除完成后**：遍历 `sidebarRight.tabsIn(sessionId)` 找出所有路径匹配或位于被删目录子树下的 Tab：无未保存草稿的直接 `sidebarRight.closeIn(sessionId, tab.id)`；存在未保存草稿的依次走既有 `installCloseGuard` 确认关闭弹窗流程。

### Rationale
- 先迁移草稿存储再执行 `replaceTab`，新挂载的编辑器组件在首帧即读取到完整草稿，零闪烁、零丢稿，且保留原面板与分栏位置。
- 复用现有 `installCloseGuard` 与 `CloseConfirmModal`，避免重复编写关闭草稿保护逻辑。

### Alternatives Considered
- 重命名后先关旧 Tab 再开新 Tab：会导致原分栏位置丢失并触发未保存关闭拦截误报。
