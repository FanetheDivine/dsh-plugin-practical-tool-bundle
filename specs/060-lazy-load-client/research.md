# Research: 插件前端按需加载与语言包分包

**Feature**: `060-lazy-load-client` | **Date**: 2026-12-17

## 1. DSH 宿主客户端分包与按需加载机制

### Decision
使用 DSH `0.3.0-rc.2` `@deepseek-ai/dsh-client-modules` 内置的同包分包协议（`dist/client.<name>.js` + `require.async('./client.<name>.js')`）。

### Rationale
- 经检查 `@deepseek-ai/dsh-client-modules/lib/client.js` 与 `@deepseek-ai/dsh-client-ui-sidebar-documentpreview` 产物：
  1. 宿主静态路由自动匹配并分发插件根产物同目录的 `client.<name>.js`（正则 `/^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$/`），URL 形式为 `/plugins/<pkg>/client.<name>.js?rev=<rev>`，自动携带版本号防缓存并适配本地与带令牌远程访问。
  2. 分包文件以 `window.__ModuleLoader__.load({ id, chunk: 'client.<name>.js', deps?, factory: (require) => { ... } })` 注册工厂，由宿主 `ClientModuleSystem` 在首次 `require.async('./client.<name>.js')` 时按需下载、并发去重并缓存结果。
  3. 当分包声明 `deps: ['./client.<dep>.js']` 时，宿主在 `materialize` 前自动并行拉取全部依赖分包，使 `factory` 内可通过同步 `require('./client.<dep>.js')` 获取共享模块单例。
  4. HMR 重载根行时，`ClientModuleSystem.drop` 会自动清理 `${id}/client.*` 工厂与缓存。
- 仓库 `package.json` 的 `files` 字段已包含 `"dist"`，所有 `dist/client.*.js` 产物天然随 npm 包发布且不额外暴露源码目录。

### Alternatives Considered
- **ESM 动态 `import()` 走自定义 `/api/dsh-practical-tools/` 路由**：需自己实现版本哈希、CORS/Token 传递、HMR 失效清理与跨分包单例共享，重复造轮子且与宿主 `window.__ModuleLoader__` 隔离体系割裂。

## 2. 全量打包体积瓶颈与分包粒度划分

### Decision
按四级粒度拆分浏览器构建产物：
1. **首屏主入口 (`dist/client.js`)**：仅保留 `src/client/index.ts`、`src/client/status.ts` 与轻量化调度/共享字典注册，不再内联五大功能块实现、配置面板、编辑器引擎与语言包。
2. **五大功能块分包**：
   - `client.sweeper.js`：侧栏清理会话按钮
   - `client.restart.js`：侧栏重启按钮
   - `client.mobile.js`：手机断点样式注入
   - `client.official-features.js`：官方功能开关配置槽位注册（其重型表单拆出至配置分包或本身仅在配置面板挂载时按需加载）
   - `client.sidebar-file-tools.js`：右侧文件栏增强主调度与轻量文件树/标签交互
3. **配置面板与重型视图分包**：
   - `client.sft-config.js`：`SidebarFileToolsConfigPanel`（仅打开字号配置面板时加载）
   - `client.official-config.js`：`OfficialFeaturesPanel` + `CompactionConfigSection` + `WorktreeConfigSection`（仅打开官方功能配置面板时加载）
   - `client.sft-dir-browser.js`：`DirBrowserTab`（仅路径栏跳转到外部目录 Tab 时加载）
   - `client.sft-draft-preview.js`：`DraftRichPreview`（仅未保存态点击即时预览时加载）
4. **编辑器共享核心 + 编辑器外壳 + 10 个独立语言分包**：
   - `client.cm-core.js`：CodeMirror 6 核心单例子集（`@codemirror/state`、`@codemirror/view`、`@codemirror/language`、`@codemirror/commands`、`@codemirror/search`、`@codemirror/autocomplete`、`@lezer/common`、`@lezer/highlight`、`@lezer/lr`）。
   - `client.editor.js`：`EditableCodeEditor`、`ConflictDiffView`、`comment-toggle`、`line-diff`（`deps: ['./client.cm-core.js']`）。
   - `client.lang-css.js`、`client.lang-javascript.js`、`client.lang-json.js`、`client.lang-python.js`、`client.lang-sql.js`、`client.lang-xml.js`、`client.lang-yaml.js`（均声明 `deps: ['./client.cm-core.js']`）。
   - `client.lang-html.js`（`deps: ['./client.cm-core.js', './client.lang-css.js', './client.lang-javascript.js']`）。
   - `client.lang-markdown.js`（`deps: ['./client.cm-core.js', './client.lang-html.js']`）。
   - `client.lang-vue.js`（`deps: ['./client.cm-core.js', './client.lang-html.js', './client.lang-javascript.js', './client.lang-css.js']`）。

### Rationale
- 当前 `dist/client.js` 为 `1.65 MB`，其中绝大部分来自 CodeMirror 6 核心、10 个 `@codemirror/lang-*` 解析器与多个功能/配置 UI。
- 将 `client.cm-core.js` 独立为单实例依赖，既保证多个语言分包与 `client.editor.js` 严格共享同一个 `@codemirror/state` / `@codemirror/language` 实例（避免 CodeMirror `Facet`/`StateField` 跨实例失效），又避免将语言解析器打包进编辑内核或相互重复内联（如 `lang-vue` 复用 `lang-html` / `lang-javascript` / `lang-css`）。
- 跨分包共享的内部轻模块（如 `locales.ts`、`rows.ts`）通过极轻的共享契约（如 `client.js` 导出或按极小常量模块各自内联几百字节，关键状态如 `sidebarDraftStore` 保存在已挂载的 `client.sidebar-file-tools.js` 并由依赖它的子分包引用）维持单一状态源。
- 实测注意：`sidebarDraftStore` 与 `requestUnifiedSave` 需在 `client.sidebar-file-tools.js`、配置/Diff/编辑器分包之间保持同一实例！因此可引入一个极小的状态桥接或直接让 `client.js` / `client.sidebar-file-tools.js` 将共享 store/接口挂载或通过 `client.sft-shared.js`（仅含 `draft-store`、`text-quote-jump`、`locales`、`rows` 等纯轻量状态，无 React/CM 重依赖）提供单例。

### Alternatives Considered
- **每个功能块各自复制 `sidebarDraftStore`**：会导致标签状态、草稿缓存与未保存圆点状态割裂，不可行。通过 `client.sft-shared.js`（仅 ~15 KB 纯状态与 API 工具）作为 `sidebar-file-tools` 子分包的共享 `deps` 可彻底避免状态分裂。

## 3. 语言包热注入与纯文本先行渲染

### Decision
- `resolveLanguageDescriptor(filePath)` 纯函数仅根据文件名后缀返回 `{ label, chunkName }` 映射，不静态导入任何 `@codemirror/lang-*`。
- `EditableCodeEditor` 构造时使用 `this.language.of([])` 先行创建纯文本可编辑 `EditorView`，立即可输入、保存、查找与跳转行号。
- 同步发起异步加载 `loadLanguageExtension(filePath)`（并发去重 + 成功结果缓存 + 失败不缓存），在 `.then()` 中检查 `!this.destroyed` 且 `this.currentPath === targetPath` 后，通过 `this.view.dispatch({ effects: this.language.reconfigure(ext) })` 热注入语言高亮与 `languageData`。
- 同步切换文件（`updateOptions` 更改路径）时递增请求代次并触发新语言包加载；旧请求返回时自动丢弃。
- `ConflictDiffView` 同理先用纯文本渲染并异步热注入当前文件语言高亮。

### Rationale
- 满足 D-002：首次打开某未缓存语言文件时零白屏、零输入延迟，网络异常时降级为纯文本编辑器且不影响保存、查找与行定位。
- 避免 `EditableDocumentBody` 在进入编辑态时因等待网络返回而销毁/重建 `EditorView` 或丢失光标。

## 4. 首次选中「文件」树 DOM 监听与样式重算优化

### Decision
针对 `src/client/sidebar-file-tools/` 中导致实机 LongTask 与样式重算的主要根因做三项定向优化：
1. **MutationObserver 变更过滤**：在 `hover-mention.ts`、`hidden-files.ts`、`editable-document.tsx` 的 `MutationObserver(records => ...)` 回调中，当收到浏览器 `MutationRecord[]` 时（无参数调用如单测桩函数仍保持全量同步路径）：
   - 忽略本插件自身注入属性/节点（如 `[data-dsh-sft-mention]`、`data-dsh-sft-hidden-dir`、`data-dsh-sft-rendered-label`）触发的级联变更，彻底阻断观察器之间的自激循环。
   - 仅当变更涉及目标选择器（如 `li[data-files-entry]`、`[data-files-show-hidden]`、`[data-textpreview-url]`）时才执行或微任务合并处理；非文件树区域的 DOM 更新（如聊天流式输出、菜单、Tooltip）以 O(1) 跳过。
2. **局部子树扫描与会话能力批量缓存**：
   - `hover-mention.ts` 在真实浏览器批次中，仅扫描 `addedNodes` / 变更目标涉及的新增 `li[data-files-entry]`，不再每次全量 `document.querySelectorAll`；且在同一批次内按 `sessionId` 缓存 `canInsertMention` 查询结果，将 34 次宿主 `sessions.binding` + `conversation.input.for` 查询合并为 1 次。
3. **合并批量 DOM 写入**：先完成属性读取再批量写入样式属性与注入按钮，减少读写交替导致的强制布局与样式重算。

### Rationale
- 前期实机对比显示：首次选中「文件」时有插件比无插件多触发 1~2 次 50~60ms LongTask，CDP `ScriptDuration` +76%、`RecalcStyleDuration` +161%。上述改造不改变任何对外 DOM 契约和单测桩协议，直接消除级联触发与全文档重复遍历。

## 5. Vitest 单元测试与构建验证兼容性

### Decision
- 抽象统一的分包加载器 `loadClientChunk<T>(chunkFile, fallbackLoader)`：
  - 在宿主打包产物（CJS 工厂环境）中调用 `require.async('./' + chunkFile)`（可通过 `tsdown` 保留全局/局部 `require.async` 调用而不被打包器吞掉或误转换）。
  - 在 Vitest / Node 单测环境中自动回退到传入的动态 `import()`（直接加载对应 `.ts` / `.tsx` 源码模块），保证所有单测无需构建产物即可独立运行并验证异步语言包热注入、并发去重、失败降级与竞态取消。
- 更新 `tests/package-pack.test.ts` 与 `tests/client-bundle.test.ts`：校验所有 `dist/client.*.js` 分包随包发布、首屏 `dist/client.js` 不包含 CodeMirror 语言包与编辑引擎关键字、且各分包均以 `window.__ModuleLoader__.load({ id, chunk, ... })` 正确声明。
