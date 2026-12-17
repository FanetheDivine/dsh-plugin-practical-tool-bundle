# Data Model: 插件前端按需加载与语言包分包

**Feature**: `060-lazy-load-client` | **Date**: 2026-12-17

## 1. 浏览器分包实体（ClientChunk）

| 字段 | 说明 | 约束 |
| --- | --- | --- |
| `id` | 宿主包名 | 固定为 `dsh-plugin-practical-tool-bundle` |
| `chunk` | 分包文件名 | 满足 `/^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$/` |
| `deps` | 同步前置依赖分包列表 | 形如 `./client.<name>.js`，由宿主并行预加载 |
| `entry` | 对应源码入口路径 | 仓库内 `src/client/...` |

### 分包清单与职责边界

| 分包文件名 | 职责 | 依赖分包 (`deps`) | 触发时机 |
| --- | --- | --- | --- |
| `client.js` | 极简入口：字典注册、状态轮询调度 | 无 | 宿主页面启动时 |
| `client.sweeper.js` | 侧栏清理会话按钮 | 无 | 状态路由 `rows.sweeper === true` |
| `client.restart.js` | 侧栏重启按钮 | 无 | 状态路由 `rows.restart === true` |
| `client.mobile.js` | 手机断点样式注入 | 无 | 状态路由 `rows.mobile === true` |
| `client.official-features.js` | 官方功能配置槽位轻量壳层 | 无 | 状态路由 `rows.officialFeatures === true` |
| `client.official-config.js` | 官方功能、压缩与 Worktree 配置面板 | 无 | 打开官方功能插件配置页时 |
| `client.sft-shared.js` | `sidebar-file-tools` 共享轻量状态与工具（`SidebarDraftStore`、文本引用跳转、文件操作 API、轻量工具函数） | 无 | 任一 `sft` 分包触发时 |
| `client.sidebar-file-tools.js` | 右侧文件栏增强调度：槽位注册、隐藏项控制、悬停 `@`、右键菜单、快捷键、路径栏、选中引用、字号与关闭守卫 | `./client.sft-shared.js` | 状态路由 `rows.sidebarFileTools === true` |
| `client.sft-config.js` | 右侧文件栏字号配置面板 | `./client.sft-shared.js` | 打开文件栏增强插件配置页时 |
| `client.sft-dir-browser.js` | 路径栏外部目录浏览器 Tab | `./client.sft-shared.js` | 路径栏跳转到非工作区目录时 |
| `client.sft-draft-preview.js` | 未保存草稿即时富文本预览 | `./client.sft-shared.js` | 未保存态点击 Markdown/HTML/SVG/CSV 预览切换时 |
| `client.cm-core.js` | CodeMirror 6 核心库单例子集（state/view/language/commands/search/autocomplete/lezer） | 无 | `client.editor.js` 或任一语言分包加载时 |
| `client.editor.js` | `EditableCodeEditor`、`ConflictDiffView`、注释切换与行级 Diff 算法 | `./client.cm-core.js`, `./client.sft-shared.js` | 首次挂载可编辑文本渲染器或打开 Diff Tab 时 |
| `client.lang-css.js` | CSS/SCSS/LESS 语言包 | `./client.cm-core.js` | 打开对应样式文件或被 HTML/Vue 引用时 |
| `client.lang-javascript.js` | JS/JSX/TS/TSX 语言包 | `./client.cm-core.js` | 打开 JS/TS 文件或被 HTML/Vue 引用时 |
| `client.lang-json.js` | JSON/JSONC/JSONL 语言包 | `./client.cm-core.js` | 打开 JSON 类文件时 |
| `client.lang-python.js` | Python 语言包 | `./client.cm-core.js` | 打开 `.py/.pyw/.pyi` 文件时 |
| `client.lang-sql.js` | SQL 语言包 | `./client.cm-core.js` | 打开 `.sql` 文件时 |
| `client.lang-xml.js` | XML/SVG/XSD/PLIST 语言包 | `./client.cm-core.js` | 打开 XML/SVG 类文件时 |
| `client.lang-yaml.js` | YAML/YML 语言包 | `./client.cm-core.js` | 打开 `.yaml/.yml` 文件时 |
| `client.lang-html.js` | HTML/XHTML 语言包 | `./client.cm-core.js`, `./client.lang-css.js`, `./client.lang-javascript.js` | 打开 HTML 文件或被 Markdown/Vue 引用时 |
| `client.lang-markdown.js` | Markdown 语言包 | `./client.cm-core.js`, `./client.lang-html.js` | 打开 Markdown/MDX 源码编辑时 |
| `client.lang-vue.js` | Vue 单文件组件语言包（含 TS/TSX/JSX/CSS 嵌套解析） | `./client.cm-core.js`, `./client.lang-html.js`, `./client.lang-javascript.js`, `./client.lang-css.js` | 打开 `.vue` 文件时 |

## 2. 语言加载状态模型（LanguageLoadState）

- **LanguageDescriptor**：
  - `label`: string（例如 `'typescript'`、`'vue'`、`'text'`）
  - `chunk`: `'client.lang-*.js' | undefined`（纯文本或无语法包后缀为 `undefined`）
  - `resolveExtension`: `(mod: unknown) => Extension`
- **Cache 状态转换**：
  1. `unloaded` → 发起加载：`inFlight.set(chunk, promise)`（并发调用复用同一个 `promise`）。
  2. `inFlight` → 成功：`loadedCache.set(chunk, mod)`，清理 `inFlight.delete(chunk)`。
  3. `inFlight` → 失败：清理 `inFlight.delete(chunk)`，不写入 `loadedCache`，允许后续重新触发重试；编辑器维持纯文本 `[]` 扩展可用。
- **实例级请求代次 (`languageEpoch`)**：
  - 每次创建编辑器或切换 `path` 时递增 `languageEpoch`。
  - 异步语言包返回后仅当 `!this.destroyed && currentEpoch === this.languageEpoch` 时才执行 `this.view.dispatch({ effects: this.language.reconfigure(ext) })`。

## 3. 功能块挂载生命周期状态（ChunkMountState）

`startRowWatch` 对 5 个功能块维护 `mounted: Map<ChunkKey, ChunkMountEntry>`：
- `mounting`：行状态首次变为 `true` 时创建隔离句柄（带 `cancelled` 标志）并异步请求 `client.<key>.js`；若在加载返回前 `rows[key]` 变为 `false` 或根 `startRowWatch` 卸载，置 `cancelled = true`，加载完成后不挂载。
- `active`：分包到达且未取消时，通过 `ctx.plugin(...)` 挂载对应 `install*`；此后状态轮询保持稳定不重复请求。
- `disposed`：行状态变为 `false` 或根上下文清理时，`fiber.dispose()` 卸载对应子插件，释放全部槽位与 DOM 监听。
