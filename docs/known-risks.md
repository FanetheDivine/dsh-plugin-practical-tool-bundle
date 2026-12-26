# 已知风险

## 宿主版本

- `@deepseek-ai/dsh-*` 处于 prerelease 阶段，接口可能在版本间变化。
- 插件在 `peerDependencies` 中把 4 个 `@deepseek-ai/dsh-*` 声明为 `>=0.4.0-alpha.2`；DSH 插件管理器按 `includePrerelease` 的 semver 范围检查，会接受 `0.4.0-alpha.2` 及更新版本。`devDependencies` 锁定 `0.4.0-alpha.2` 用于构建与测试。
- 版本范围只决定宿主是否接受插件，不保证宿主 API 兼容。升级 DSH 后可能因接口或行为变化出现插件装载失败、状态路由报错、界面不显示或功能异常；各功能行依赖的宿主接口见下文对应小节。
- `@deepseek-ai/dsh` `0.4.0-alpha.2` 要求宿主运行时为 Node.js `^24.22.3 || >=26.13.1`；更新 DSH 后按对应版本检查 Node.js 要求。
- 升级 DSH 后按[实机验证](./development.md#实机验证)在目标版本宿主上验证装载与核心功能。
- 实机测试按 `package.json` 锁定的 `@deepseek-ai/dsh-*` 版本在隔离临时缓存目录（`RDT_HOST_CACHE`）安装独立 `@deepseek-ai/dsh`，并使用独立 `DSH_HOME` 与独立 `test-workspace`，不触碰本机 `~/.dsh` 与项目仓库目录。

## 安装 rc 依赖

pnpm 的 minimum release age 策略会拒绝发布时间过短的包，或将传递 peer 依赖（如 `cordis-plugin-include`、`cordis-plugin-group`、`cosmokit`、`schemastery`）回退解析为旧版本。

- 近期发布的直接与传递 `@deepseek-ai/*` 依赖均须以 `<包名>@<版本>` 列入 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`。
- 升级后运行 `pnpm peers check` 确认无未满足的 peer 依赖；若锁文件已把传递 peer 固定在旧版本，需将其目标版本列入 `minimumReleaseAgeExclude` 并同步刷新锁文件解析。
- 列入规则见[宪章](../.specify/constitution.md)原则 I。

## loader 内部 API

- 聚合状态路由与官方功能状态读取 `loader.entries()` 的 `disabled` 与 fiber 状态；这两项属于 loader 内部结构。
- 宿主升级后字段可能变化，表现是状态路由判断错误：界面该出现时没有出现，或该消失时没有消失。
- 条目 id 的组路径前缀由 loader 决定，当前是 `include:<行 id>`；前缀风格变化时按最后一段匹配仍然有效，同名行会取第一个匹配。
- `FiberState` 在运行时不存在，代码按序号 1/2 判断，改动需要同步核对 cordis 的枚举顺序。

## 官方功能管理

- 本行通过宿主 `pluginManager.setPluginEnabled` 直接修改当前 profile 的 `cordis.patch.yml`；无 profile 或未挂载 `pluginManager` 的运行模式退化为只读查看。
- 停用本行或卸载本包不会自动回滚已写入 `cordis.patch.yml` 的禁用条目，用户需通过面板重新打开或手动编辑 profile 补丁恢复。
- `plan`（`ui-plan`）与 `present`（`deliverable-file-references`）只停用宿主层行，改不了 `standard`/`ptc`/`cordis` 预设声明中直接挂载的 `/plan`、`exit_plan_mode` 与 `present` 工具。
- `goal` 宿主行被官方预设强依赖，实测停用会导致 `standard`/`ptc`/`cordis` 三个预设 `broken`，因此不纳入受管清单。
- `workspace-dependencies` 在 bundle 层使用 `!!js` 条件表达式，本行在恢复启用时通过删除 profile 覆写避免误写 `disabled: false`；若用户在外部手写了 `disabled: false`，需手动清理。
- 未开启 HMR 的 profile 在切换后需重启 DSH 生效；高优先级覆盖层（home patch 或 `--patch`）优先于 profile 补丁。

## 简洁模式预设

- lite 的模块清单是官方 standard 的子集，宿主升级后需要核对新增工具与配置变化。
- `lite-send-message` 复制官方 `send_message` 的参数与执行语义，宿主改动时需要同步。
- 五段行为提示词是固定英文文本，修改时同步测试与文档。
- 预设改动只影响新建会话。
- `preset-lite` 由本包模块注册，Web 预设编辑器不再以宿主 `@deepseek-ai/dsh-agent-preset` 行编辑它。
- 热替换本包时，重复预设 id 会保留旧注册并记录 warning，新注册在重启后生效。

## Agent优化

- 配置面板与热切换依赖宿主 `Config` schema 的 `volatile` 字段投影、`plugins.row.config` 槽位、`props.form` 修订栅栏写入与 `loader/volatile-update` 事件；宿主调整 schema 格式、配置命名空间、volatile 更新语义或行槽位时，面板可能不可用或保存后不生效。
- 探针路由与压力动作依赖宿主 `agents` 服务、Agent 作用域 `tools.register()` 的输出声明校验与同步 `tools/change` 语义；宿主调整工具定义契约时 `stress` 返回错误且不修改插件状态。探针只记录计数与耗时，不保存会话正文；`stress` 仅在 `DSH_PRACTICAL_TOOLS_PROBE=1` 时开放，默认返回 403。
- 宿主 `tools/change` 监听绑定在根行上下文，生命周期覆盖能力子插件热切换；根行停用期间三个能力与探针订阅一并释放。宿主调整事件作用域或 Cordis 代理原始对象符号时，需要重新核对代理身份与监听绑定。
- 完全权限切换后的首轮请求依赖 `sandbox/mode` 事件在组装工具列表前触发，并在同步阶段隐藏 `pwsh`；若宿主在发出权限事件前已固定当轮工具列表，新工具列表从下一轮生效。受限模式下 Git Bash 与 Windows 沙箱不兼容，插件保留 `pwsh`。
- 工具变更协调器依赖宿主 `tools.register()`、释放函数与 `tools.restrict()` 在调用栈内同步发出 `tools/change`；宿主改为异步发事件时，自写入屏蔽与合批窗口可能失配，需要同步核对。
- 合并后不再声明旧三行的独立行 id、导出子路径与元数据，已有 profile 中残留的旧行覆写或禁用条目需用户手动清理。
- 精简工具 Schema 在所有原生会话中无条件清理沙箱提权参数与 `bash`/`pwsh` 的 `description` 参数；该能力依赖 `@deepseek-ai/dsh` `0.4.0-alpha.1` 及以上版本解除 `dsh-tool-bash`/`dsh-tool-pwsh` 内部闭包必填校验并在 `dsh-client-ui-tool` 通过 `block.meta.cwd` 识别一次性终端卡片，同时依赖 `agent/created`、`agent/disposed`、`tools/change` 与 `agent.ctx.tools.register` 的作用域覆盖语义，宿主升级调整上述契约时需同步核对。
- 精简工具 Schema 通过匹配模块名 `/tool-(?:executor|registry)-(?!native\b)/` 跳过 PTC 等自定义执行器预设；第三方自定义执行器不遵循该命名规则时可能被误识别为 native。
- 后台任务等待规范按段名 `tool:jobs` 定位宿主提示，判定依赖装配上下文的 `toolStep.declarations` 与 PTC 会话的 `tools:sdk` 段工具声明（含 `tools.<name>:` 签名行）；宿主升级改段名、绑定声明格式或旁路装配契约时需同步核对。
- `job_output` 影子依赖宿主 `tools.getRegistration()`（缺失时依次回退 `tools.registered()` 与 `tools.get()`）、`agent.ctx.tools.register()`、`agent/created`、`agent/disposed`、`tools/change` 以及 `wait`/`timeout_ms` 参数名；预设声明 `complete` 提示词时宿主恢复该段为唯一段落，提示词替换不生效；规则与描述为静态英文文本，宿主改动 job 工具名或后台任务机制时需同步更新。
- pwsh 替换仅在 Windows 上且会话处于 `danger-full-access` 模式（或未启用 `sandboxPolicy`）时生效；Git Bash（MSYS2）不兼容 Windows 低完整性 `windows-acl` 受限令牌（会产生 `couldn't create signal pipe, Win32 error 5`），因此 `read-only` 与 `workspace-write` 会话保留宿主 `pwsh`。
- pwsh 替换依赖用户本机已安装 Git for Windows（或配置 `bashPath` / `DSH_GIT_BASH_PATH`）；探测在行启用且该选项开启时执行一次，安装或修复 Git Bash 后需重启或重载本行生效。
- pwsh 替换依赖宿主运行中安装里的 `@deepseek-ai/dsh-bash-local` 与 `@deepseek-ai/dsh-tool-bash`、`agent/created` 串行 await、`session/event` 的 `sandbox/mode`、`tools.restrict` 与作用域工具语义；退出码说明去重依赖段名 `tool:bash`、`tool:pwsh` 与装配上下文的 `agent`；报错提示依赖 `parseExitStatus` 的尾部 `[exit code: N]` / `[killed by signal: X]` 正则契约；默认保留 Git Bash 原生 MSYS 路径转换，模型向 Windows 原生程序传递 `/` 开头参数时需按提示自行规避。

## 性能优化

- 关闭左右侧边栏过渡与渐显动画依赖宿主 `AppFrame`（`[data-animating]`、`[data-rightbar-col]`、`[data-side]`、`[data-sidebar-drawer]`、`[data-sidebar-mask]`）、`SidebarRoot` 与 `WorkspaceBrowser`（`[data-sidebar-toggle]`、`[data-sidebar-animating]` 与 CSS Module 语义类名片段 `wide`、`fading`、`railIn`）以及 `SidebarRight`（`[data-sidebar-right-panel]`、`[data-dockkit-host="dock"]`、`[data-dockkit-empty]`、`[data-dockkit-divider]`）约定；宿主改版调整这些属性或类名结构时对应规则失效并恢复默认动画。
- 终端标签页保持挂载依赖宿主 `terminal` 标签页 kind、`sidebarRightTabs.get`/`subscribe` 接口与未冻结的可扩展定义对象；宿主改名、冻结定义或调整保留机制时跳过写入并输出警告，终端恢复宿主默认行为。
- 直接修改定义属性不会触发宿主注册表通知，切换标签页或会话时才按新值保留或卸载正文。
- 每个访问过的终端在关闭前保留 xterm 实例与输出流，占用内存并继续接收输出；停用「性能优化」行可恢复宿主默认重连行为。

## 右侧文件栏增强

- 隐藏项默认开启通过 `ctx.slots.entries('sidebar.right.pane.tab')` 读取宿主 `ui-sidebar-files` 注册项并调用 `setSearchPreferences` 直接同步；宿主调整内部注册项结构时静默跳过，不做 DOM 兜底同步。
- 文本直接编辑通过 `sidebar.right.tab.document` 槽位以 `priority: -2` 覆盖宿主的 `code` 与 `text` 两个正文键，并借助 `[data-document-viewer-menu]` 与 `[role="menu"]` 收敛为二态；观察器收敛于 `[data-rightbar-col]`、其父容器浅层及 `document.body` 直接子节点浅层，宿主调整正文键名或更高优先级时需同步核对。
- 单文件编辑上限固定为 `4 MiB`，二进制文件与非普通文件拒绝编辑；外部同时修改同一文件时返回 `409` 冲突由用户选择重新加载或覆盖保存。
- 字号持久化依赖宿主 `configEditor.edit()` 写入当前 profile；无 `configEditor` 的只读运行环境仅支持查看当前配置。
- 悬停 `@` 引用通过纯 CSS 伪元素挂载于宿主文件树行主操作元素末尾（`li[data-files-entry][data-files-path] > div:not([data-dsh-sft-inline-host]):hover > button|span:first-child::after`），不向文件树注入按钮 DOM 也不注册 `MutationObserver`；悬停变绿与点击拦截基于名称末尾元素几何坐标计算，依赖宿主文件树 `data-files-entry`、`data-files-path`、主操作元素内部末子节点为名称容器、`[data-sidebar-right-session]` 与 `--dsw-*` 主题令牌。
- 悬停 `@` 伪元素仅在支持鼠标悬停时显示，无原生 tooltip 与悬停禁用态，点击时按输入框状态提示结果；引用芯片的提及拼写与宿主 `formatFileMention` 保持一致，文件夹带闭合引号与结尾斜杠。
- 选中文本引用与点击跳转依赖宿主 `inputTriggers.registerSource`、`uiConversation.userText.register`、`conversation.user.text.node` 槽位、`sidebarRight.openResource` 及 `[data-document-markdown]` 结构；文件存在未保存修改时不弹出浮窗；Markdown 渲染态通过源码匹配反查 1-based 行列，在复杂嵌套语法或大段重复文本处可能存在定位偏差，点击跳转严格按原行列号定位并在越界时钳制到有效范围。
- Markdown 渲染态行号定位高亮依赖宿主 `sidebar.right.tab.document.action` 槽位（`MARKDOWN_BODY_ID`）、`[data-document-markdown]`、`[data-document-frontmatter]` 与 `[data-textpreview-body]` 结构以及 `MarkdownText` 块级 DOM 顺序；宿主改动该槽位契约、滚动容器属性或 Markdown 块渲染结构时，复杂嵌套语法可能出现定位偏差或回退为无高亮。
- 文件树右键操作、行内编辑、上方路径栏编辑与目录浏览依赖宿主 `ctx.contextMenus`（要求同步调用 `resolve`）、`sidebar.files.tree` 工厂（含 `highlight` 与 `omitted`）、`[data-files-page]`、`[data-files-entry]`、`[data-files-path]`、`[data-textpreview-path]`、`[data-files-body]`、`[data-files-reload]`、`[data-files-search-toggle]` 与 `[data-files-search]` 约定，并通过文档捕获阶段 `contextmenu`/`keydown` 限定菜单仅作用于右侧文件树；宿主调整这些扩展点、属性或异步派发菜单时需同步核对。
- 目录浏览 Tab 顶栏的外部应用打开按钮消费宿主 `@deepseek-ai/dsh-host-open-in-app` 的 `open-in-app/apps`、`open-in-app/icon/<id>` 与 `open-in-app/open` 路由，并与原生共享 `localStorage['dsh.open-in-app.choice']`；宿主移除路由或无本机可用应用时自动隐藏按钮。
- 原生文件 Tab 与插件文件夹 Tab 的 `Ctrl+F`（macOS `Cmd+F`）通过捕获阶段 `keydown` 驱动 `[data-files-search-toggle]` 与 `input[data-files-search]`，依赖 `[data-files-page]`、`[data-sidebar-right-panel]`、`.cm-editor`、`[data-code-preview]` 与 `.xterm` 作用域标识隔离其他区域。
- 子文件夹在新 Tab 打开依赖目录行主操作按钮结构、`[data-sidebar-right-session]`、`sidebarRight.tabDomain.occurrence().navigation` 的目录参数、`sidebarRight.tabDomain` 与 `sidebarRight.focus`，并通过捕获阶段 `contextmenu`/`keydown` 区分目录行与路径标签；宿主调整行结构、导航记录或菜单触发方式时需同步核对。
- 编辑态注释快捷键接管依赖宿主 `ctx.shortcuts` 服务的 `shortcuts.open` 命令对象、内部 `registry.commands` 映射与 `catalog` 有效绑定结构；宿主调整命令 id、命令对象可写性或注册表结构时自动降级为宿主默认快捷键分发，桌面端编辑器内可能重新弹出「快捷键」速查，需同步核对。
- `/ops/*` 路由与本机文本编辑器允许读写与浏览宿主进程可读写的本机路径，通过 `WorkspaceFileScope.roots` 提取 `host.kind === 'local'` 绑定并严格保护本地会话工作区根目录不被重命名或删除；远程 `exec-host` 文件树右键不挂载本地文件操作菜单，且纯远程会话下 `sidebar-file-tools` 不会把远程工作区路径当作本机工作区根目录。
- 本机系统剪贴板读取通过零依赖系统命令实现（Windows 使用 `powershell.exe`，macOS 使用 `osascript`，Linux 使用 `wl-paste`/`xclip`），依赖宿主与客户端位于同一本机；纯远程浏览器访问降级读取浏览器 `paste` 事件中的文件且单批上传上限为 `32 MiB`。
- Shell 卡片粘贴后清除选中高亮依赖 `@xterm/xterm` 对空 `paste` 事件与括号粘贴模式的处理（启用模式时发送空括号帧，关闭时触发空 `onData` 且被宿主终端模型忽略）以及用 `ClipboardEvent.isTrusted` 区分原生与合成粘贴；宿主升级调整这些契约后可能重新出现粘贴高亮或产生额外输入，需重新执行隔离实机验证。
- Shell 卡片连按撤销/重做通过 `TerminalUndoDispatcher` 基于预期命令快照顺序发送差分步骤，依赖 shell 按输入顺序处理 PTY 输入与控制序列；前台程序改变输入处理顺序或忽略控制序列时连续撤销结果可能偏离预期，需重新执行隔离实机验证。
- Shell 卡片选区删除、多行上下换行、提示符退格保护与 `Ctrl+Z` 撤销重做依赖 `@xterm/xterm` `DomRenderer` 的 `.xterm-rows`、`.xterm-cursor`、`.xterm-selection` 与 `.xterm-viewport` DOM 结构及常见提示符前缀格式；宿主切换为 Canvas/WebGL 渲染器或使用非标准提示符格式时对应输入增强将安全回退为终端原生行为，且 Git Bash 在用户手动强制配置非 UTF-8 区域设置时删除多字节非 ASCII 字符仍依赖提示符起点边界阻断保护 `$ ` 不被擦除。
- Windows 终端 UTF-8 自动注入通过包装宿主 `ctx.subprocess.spawnTerminal` 实现：宿主将 `spawnTerminal` 设为不可写或调整 `SubprocessTerminalSpawnSpec.env` 字段时桥接静默跳过；若用户已在 `~/.bashrc`、`~/.bash_profile`、系统环境变量或终端配置中显式设定非 UTF-8 `LANG`/`LC_ALL`/`LC_CTYPE`，启动后的壳初始化脚本或已有区域配置优先于插件默认值。

## 共享宿主实例

- 插件运行时使用宿主提供的 cordis、dsh-session、dsh-llm 与 dsh-skill。
- 这些包被打进 bundle 时会产生第二份实例，`appendPluginRecord` 的品牌检查随之失败。
- 保持 external 的规则见 [how-it-works.md](./how-it-works.md#依赖复用)。

## 删除会话

- 清理直接调用宿主 `workspaceRegistry.deleteSession` 永久删除会话、子代理/侧栏后代与持久化记录，无法撤销。
- 打开中的会话（`keepIds`）、运行中的会话（`workspace/session-activity` 非空）与仍持有活跃写句柄的会话（`SessionAlreadyOwnedError`）会被跳过或延后。
- DSH `0.4.0-alpha.2` 的 `session-controller` 尚未在 `workspace/session-stop` 释放已激活会话的写句柄；本轮启动后已创建或恢复的会话在直接清理时返回 `SessionAlreadyOwnedError` 并计入 `deferred`，重启 DSH 后转为冷会话即可直接删除。
- 打开状态只覆盖当前客户端：同一会话在另一个浏览器窗口或客户端打开时仍会被删除。
- 读不到界面持有信息时按无打开会话继续清理，打开中的会话可能被删除。
- 已归档集合中仍有条目但持久层已无记录的会话会被宿主静默忽略。

## 重启

- 桌面重启依赖 Windows 的 `explorer.exe` 与 Windows Script Host；两者不可用时返回失败原因与日志路径。
- 网页场景在受理后退出当前进程；端口被其他进程占用时新进程可能启动失败，日志在 `~/.dsh/logs`。
- 页面在重启期间需要持续轮询，浏览器休眠会推迟刷新。

## 前端产物

- 前端产物是宿主约定的闭包工厂格式，格式变化时表现为界面不出现。
- `PLATFORM_MODULES` 是宿主冻结模块表的副本，宿主升级后需要核对。
- 前端服务可选：`slots`、`locale`、`workspaces` 缺失时对应功能静默跳过。
- 状态路由请求失败时保留当前界面，因此行停用后最多延迟一个轮询周期才消失。

## 技能监听

- 技能目录不存在时按 5 秒间隔探测，目录创建前不会报错。
- 同时监听的项目数上限为 64，超出后淘汰最久未使用的项目。
- 单个技能文件超过 256KB 时跳过。

## Windows 长路径

`node_modules` 嵌套很深，路径可能超过 Windows 的 260 字符上限。

- `git worktree remove` 此时报错 `Filename too long`。
- `finish-worktree.sh` 遇到该错误时用 Node.js `rmSync` 删除目录，再运行 `git worktree prune`。
