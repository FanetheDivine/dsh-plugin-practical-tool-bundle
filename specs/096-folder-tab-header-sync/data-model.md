# Data Model: 插件文件夹 Tab 与原生文件 Tab 顶部路径栏能力同步及 Ctrl+F 搜索

## 1. DirectorySearchRequest（后端搜索入参）

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `sessionId` | `string \| undefined` | 可选，非空字符串用于解析相对基准目录 | 当前会话 ID |
| `path` | `string` | 必填，非空，解析后须为宿主可读目录 | 搜索根目录路径（支持绝对路径与 Windows `/c/...`） |
| `query` | `string` | 必填，`trim()` 后非空，长度 `1..512` | 搜索词；不含 `/` 匹配条目名，含 `/` 匹配 `/` 分隔相对路径 |
| `excludedPaths` | `readonly string[]` | 可选，默认 `[]`，单条经字面相对路径校验 | 排除的字面名称或根相对路径列表 |
| `includeHidden` | `boolean` | 可选，默认 `false` | 是否包含 `.` 开头的隐藏文件与目录 |
| `respectGitignore` | `boolean` | 可选，默认 `true` | 是否应用 `.gitignore` 规则过滤 |

## 2. DirectorySearchMatch & DirectorySearchResult（后端搜索出参）

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `ok` | `true` | 固定为 `true` | 成功标记 |
| `path` | `string` | POSIX 正斜杠规范化绝对路径 | 实际搜索的根目录路径 |
| `matches` | `readonly DirectorySearchMatch[]` | 最多 `maxResults`（默认 512）项，按深度升序再按路径升序 | 匹配条目列表 |
| `matches[].path` | `string` | `/` 分隔相对路径，无前导与尾随 `/` | 相对搜索根的路径 |
| `matches[].type` | `'file' \| 'directory' \| 'other'` | 枚举值 | 条目类型 |
| `truncated` | `boolean` | 总命中数超过 `maxResults` 时为 `true` | 结果是否截断 |
| `incomplete` | `boolean` | 扫描条目数触达 `maxEntries`（默认 100000）或存在无权限子目录时为 `true` | 扫描是否不完整 |

## 3. DirSearchPreferences（目录搜索偏好，持久化）

存储位置：`localStorage['dsh.sidebar-files.workspace-search.v1']`，顶层为 `Record<string, Partial<DirSearchPreferences>>`，键为 `workspaceKey(dir)`（去尾斜杠并保留盘符根 `/`）。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `rules` | `readonly ExclusionRule[]` | 原生 19 项默认规则，全部 `enabled: true` | 排除路径规则列表，最新添加项位于顶部 |
| `rules[].path` | `string` | 必填，非空、无 NUL、非绝对路径、无 `.`/`..` 段、无通配符 `* ? [ ] { } !` | 归一化排除路径 |
| `rules[].enabled` | `boolean` | `true` | 该规则是否生效 |
| `showHidden` | `boolean` | `true`（未记录时的插件默认值） | 是否在目录树与搜索中显示隐藏项 |
| `respectGitignore` | `boolean` | `true` | 是否尊重 `.gitignore` |

读写约束：
- 存储内缺少某字段或字段类型非法时按单字段回退默认值。
- `showHidden` 写入规则：写入与原生默认 `false` 不同的值或保留已有用户切换值；新目录未显式关闭前默认按 `true` 生效，显式关闭后写入 `showHidden: false` 持久保存。

## 4. CachedDirBrowserState（模块级 Tab 状态缓存）

键：`dirBrowserCacheKey(sessionId, dir)`。功能行停用或单测重置时通过 `clearDirBrowserStateCache()` 清空。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `expanded` | `readonly string[]` | 常规目录树已展开路径列表 |
| `levels` | `Readonly<Record<string, DirLevelRecord>>` | 已加载目录层级快照 |
| `searchBarOpen` | `boolean` | 搜索栏是否展开 |
| `searchQuery` | `string` | 当前搜索输入框内容 |
| `searchExpanded` | `readonly string[]` | 搜索结果树中用户维护的展开目录列表 |
| `searchResult` | `DirSearchState` | 搜索态：`idle` / `ready(query, matches, truncated, incomplete)` / `failed(query, message)` |

状态转换：
- 点击搜索按钮：切换 `searchBarOpen`，保留 `searchQuery` 与 `searchResult`。
- 输入非空 `searchQuery`：中止上次在途搜索请求，发起新搜索，成功后转为 `ready` 并按搜索树初始化 `searchExpanded`。
- 清空 `searchQuery` 或在搜索态按 `Escape`：`searchQuery` 置空，`searchResult` 归 `idle`，视图回到常规目录树。
- 点击刷新按钮：静默重读常规目录树已加载层级；当 `searchQuery.trim() !== ''` 时同步重新执行目录搜索。

## 5. OpenInAppCatalog & Choice（外部应用打开）

存储位置：`localStorage['dsh.open-in-app.choice']`，值为所选应用 ID 字符串。

| 实体 | 字段 | 说明 |
| --- | --- | --- |
| `OpenInAppItem` | `id: string`、`name: string`、`icon: string` | 宿主探测返回且受支持的应用条目，图标为 `open-in-app/icon/<id>` |
| `OpenInAppCatalog` | `apps: readonly OpenInAppItem[]`、`preferred: OpenInAppItem \| undefined` | `preferred` 优先匹配已保存 `choice`，未命中时取 `apps[0]`，空列表时为 `undefined` |
