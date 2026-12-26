# 工作机制

## 包结构

一个 npm 包承载多个宿主行、一个预设声明与两个预设子行。宿主按 `cordis.patch.yml` 的 `name` 分别 import 各入口。

| 入口 | 行 id | 作用 |
| --- | --- | --- |
| `dist/index.mjs` | `dsh-plugin-practical-tool-bundle` | 根行：聚合状态路由，并拥有浏览器半部 |
| `dist/lite-preset.mjs` | `preset-lite` | 简洁模式预设注册 |
| `dist/agent-optimization.mjs` | `agent-optimization` | Agent 优化：精简工具 Schema、后台任务等待规范、pwsh 替换与 `change_workdir` 四个可配置能力 |
| `dist/experience-optimization.mjs` | `experience-optimization` | 体验优化：侧栏能力增强、Shell 保持连接、禁止过渡动画、加载项目 Claude 技能、推理报错自动重试与非正常结束 Turn 允许 Fork 六个可配置能力 |
| `dist/widgets.mjs` | `widgets` | 小工具：重启按钮与清理会话按钮两个可配置能力 |
| `dist/official-features.mjs` | `official-features` | 官方插件配置：上下文压缩引擎挂载与配置、官方宿主功能开关 |
| `dist/codex-behavior.mjs` | `codex-behavior`（预设子行） | 简洁模式的五段通用行为约束提示词 |
| `dist/lite-send-message.mjs` | `lite-send-message`（预设子行） | 简洁模式的 `send_message` 工具与身份上下文 |
| `dist/client.js` | 随根行 | 浏览器入口：字典注册、状态轮询与按需分包调度 |
| `dist/client.*.js` | 随根行 | 25 个浏览器按需分包：各功能与配置面板、文件栏工具、编辑内核与 10 种语言包 |

`assets/launcher.cjs` 由重启行以 detached 进程启动，通过 `new URL('../assets/launcher.cjs', import.meta.url)` 定位，因此必须随包发布。

## 简洁模式预设

`preset-lite` 声明位于 `cordis.patch.yml` 的 insert 列表，`id` 为 `lite`，`order` 为 2。该行由本包模块 `dsh-plugin-practical-tool-bundle/lite-preset` 注册，官方 `standard.patch.yml` 保持原样。

- `plugins` 为保留模块清单：persona、项目指令、时间、bash/pwsh、文件（`applyPatch: false`、`readLimit: 300`）、搜索、后台任务、技能、工具技能、`tool-subagent`、`lite-send-message`、网络与压缩组。
- 注册模块把清单原样交给 `agentPresets.register`，不探测引擎、不组合 shell 行；`tool-bash` 与 `tool-pwsh` 按 `!!js` 平台条件各自启用。
- Windows 上的 `pwsh` 由 `agent-optimization` 行的 `bashInsteadOfPwsh` 选项统一替换为 `bash`，简洁模式不再自带该逻辑。
- 注册模块在 `apply` 上设置 `Symbol.for('cordis.group')`，让 Loader 保留 `plugins` 中的 `!!js` 节点，由预设注册表挂载时求值。
- persona 前缀为空串，系统提示词保留宿主身份句与保留模块的官方工具指引段。
- `codex-behavior` 注册五段通用行为约束提示词：`codex:scope-changes`（100）、`codex:actions-risk`（110）、`codex:execution-decisions`（120，含探索/并行委派 `subagent` 与 `send_message` 唤醒规则）、`codex:verification-honesty`（130）、`codex:communication`（140，含使用标准 Markdown 链接、无 `file://` 前缀的文件系统绝对路径与 GitHub `#L<n>`/`#L<n>-L<m>` 行号片段、标签带 `:行号`/`:起始行-结束行` 标识引用文件的规则，并明确 Windows 盘符路径省略前导 `/`），位于工具规则之前。
- `lite-send-message` 注册 `send_message` 工具与 `lite-send-message:identity` 身份上下文；根代理与子代理按名称互相回话。
- 预设贡献 15 个工具名；会话工具目录另含宿主全局行提供的工具。
- 预设改动只影响新建会话；热替换出现重复 id 时保留旧注册并记录 warning。

## Agent优化行

`agent-optimization` 将精简工具 Schema、后台任务等待规范、pwsh 替换为 bash 与 `change_workdir` 工作区切换四个能力合并在一个宿主功能行中，依赖 `tools`、`agents` 与 `systemPrompt`。

- 行配置由 `@deepseek-ai/schemastery` 的 `Config` schema 定义：`slimToolSchema`、`jobBackgroundWait`、`bashInsteadOfPwsh`、`changeWorkdir` 四个布尔选项默认开启，`bashPath` 为可选 Git Bash 路径；字段均标记 `volatile` 供宿主配置表单投影。`resolveAgentOptimizationConfig` 读取并解包宿主 `Volatile` 引用，对缺省或非法开关回落开启并忽略空白路径。
- Plugins 页行配置面板由 `client.agent-optimization.js` 分包注册到 `plugins.row.config`，使用宿主 `props.form` 与 DSH 原生 `Switch`、`Input`、`Button` 呈现四个开关与路径输入，保存时通过 `form.mutate` 按差异写入 profile。
- 本行把四个能力各自挂载为子插件并监听 `loader/volatile-update`：配置保存后只重建发生变化的选项，关闭时释放对应监听、影子、工具限制、补丁与子插件，重新开启对已有与后续新建 Agent 生效；`bashPath` 变化时重建 Git Bash 子插件。行停用时释放全部子插件与根级监听。
- 根行在自身上下文绑定宿主 `tools/change` 监听，各能力子插件共享该监听；配置热切换只重建能力订阅，宿主监听保持到整行卸载。
- 完全权限会话切换时先同步隐藏 `pwsh`，再异步挂载本机 Git Bash 与 `bash` 工具；切回工作区内修改或只读模式时解除隐藏并卸载 bash，避免同一轮请求同时列出两个 shell 工具。
- 根行提供认证探针路由：`GET /api/dsh-practical-tools/agent-optimization/probe` 返回协调事件、屏蔽、批次、监听调用、每能力同步耗时、错误数以及三个能力的影子与挂载计数；`POST` 仅在 `DSH_PRACTICAL_TOOLS_PROBE=1` 时接受 `reset` 与 `stress`，`stress` 通过活跃 Agent 作用域 `tools.register()` 与释放真实写入工具并在响应前清理临时工具。探针只保存计数、耗时、时间戳与能力名。

### 精简工具 Schema

- 启动时遍历 `ctx.agents.list()` 并监听 `agent/created`、`agent/disposed` 与共享协调器的 `tools/change` 刷新。
- 通过 `agentPresets.inspectCompositions(agent.ctx)` 识别使用非 native 执行器/根注册表（如 `@deepseek-ai/dsh-tool-registry-ptc` 或 `@deepseek-ai/dsh-tool-executor-ptc`）的会话并跳过。
- 对其余原生会话，在 `agent.ctx` 作用域内通过 `tools.register()` 为 `bash`、`pwsh`、`edit`、`write` 注册影子定义，覆盖外层/预设层的同名定义；当会话自有层已存在同名 shell 工具（如 `bashInsteadOfPwsh` 挂载的 `bash`）时，通过与 `changeWorkdir` 共享的 `WeakMap` 可逆原地补丁（`src/slim-tool-schema/in-place.ts`）覆盖并在停用时精确恢复。
- `edit` 与 `write` 仅浅克隆并移除 `parameters` 中的 `sandbox_permissions` 与 `justification`，保留其余全部成员；`bash` 与 `pwsh` 同时移除 `description` 参数与顶层描述中的 `Provide \`description\` before \`command\` in the arguments.` 引导句，并在 `execute`、`presentCall`、`presentResult` 入口剥离空白或非字符串的 `description` 入参。同步时先释放旧影子与原地补丁再重读底层定义，跟进 `jobs` 变化引发的工具重建。

### 后台任务等待规范

- 在 `system-prompt/assemble` 瀑布上注册监听：`next()` 之后把 `tool:jobs` 段的文本换成等待规则，段名、位置与段数不变。
- 注入条件是装配上下文的 `toolStep.declarations` 命中 `job_output`、`job_list`、`job_kill` 之一；PTC 根只声明 `run_code` 时，按装配结果 `tools:sdk` 段里的顶层工具声明识别 job 绑定；缺少 `toolStep` 的旁路装配保持原文。
- 启动时遍历 `ctx.agents.list()` 并监听 `agent/created`、`agent/disposed` 与共享协调器的 `tools/change` 刷新，通过 `host.tools.getRegistration('job_output', agent)`（缺失时依次回退 `tools.registered` 与 `tools.get`）读取底层 `job_output` 定义，在 `agent.ctx.tools.register()` 注册覆盖影子，同时生效于原生工具表与 PTC `tools:sdk` 绑定。
- 影子定义移除 `parameters` 中的 `wait` 与 `timeout_ms`、替换顶层 `description`，并在 `execute` 与 `presentCall` 调用前剥离越界传入的 `wait`/`timeout_ms`；其余 `output`、`finalizeContent` 等宿主成员原样保留。
- 监听注册在宿主层；`dsh-scope` 放行未打标签的监听者，因此每个会话的装配都会经过本能力，预设 id 不参与判定。
- 预设声明 `complete` 提示词时，宿主在瀑布之后把该段恢复为唯一段落，本能力的提示词修改随之丢弃。

### pwsh 替换为 bash

- 仅在 Windows 上工作，其他平台直接返回。
- 启用时按顺序探测用户本机 Git Bash：`config.bashPath` → `DSH_GIT_BASH_PATH` → Windows 注册表 `GitForWindows` → `PATH` 中 `git.exe` 推导 → 常见安装目录。优先选择 `bin\bash.exe`，排除 WSL 与 rubash shim，并用 `--version` 验证为真实 MSYS2 GNU Bash；不可用时输出 warning 并保留 `pwsh`。
- 仅对处于 `danger-full-access` 模式（或未挂载 `sandboxPolicy`）的会话生效；`read-only` 与 `workspace-write` 会话保留宿主 `pwsh`。
- 对符合条件的会话在 `agent.ctx` 作用域内挂载隔离的 `shell` 领域：基于运行时解析的宿主 `@deepseek-ai/dsh-bash-local`（`LocalBashExecutor`）构造 `GitBashExecutor`（以 `[bashPath, '-c', command]` 委托 `executeArgv`，`sandboxMode = undefined`），并在 Windows 缺少有效 `LANG`/`LC_ALL`/`LC_CTYPE` 时由 `resolveGitBashUtf8Env` 补充 `LANG=C.UTF-8`，配合宿主 `@deepseek-ai/dsh-tool-bash`。
- 挂载后原地装饰该会话的 `bash` 定义：顶层描述改写为 Windows Git Bash（MSYS2）说明，写明无法通过独立 argv 传参、MSYS 自动路径转换及 Windows/POSIX 路径解析注意事项；前景非零退出码、信号终止、超时与非中止基础设施报错附带一句英文 Git Bash 排查提示，插入在末尾 `[exit code: N]` / `[killed by signal: X]` 标记之前以兼容宿主 `parseExitStatus`。
- 用 `tools.restrict({ deny: ['pwsh'] })` 隐藏继承自预设的 `pwsh`；会话自身已注册的私有同名工具不受影响。
- 在 `system-prompt/assemble` 瀑布上按 `context.agent` 匹配生效替换状态：命中时把 `tool:bash` 段文本置空，撤回与宿主 `tool:pwsh` 段重复的退出码说明；`tool:pwsh` 段与其他内容保持原样。会话切回受限模式、销毁或停用本行后不再处理。
- 生效与同步时点：`agent/created` 串行 await 完成初始替换；启用时清扫已有会话；监听全局 `session/event` 的 `sandbox/mode` 事件实时挂载或释放；`tools/change` 经共享协调器刷新补挂与补装饰。
- 任一步失败只记录 warning，`pwsh` 保持可用，不阻断会话创建；会话释放或能力停用时解除隐藏并卸载子插件，`pwsh` 立即恢复。

### 工作区目录切换工具

- 在宿主 `ctx.tools.register()` 注册 `change_workdir`，除显式收紧工具白名单的 `chat` 预设外，对 `standard`、`ptc`、`cordis`、`lite`、`minimal` 与自定义预设均可用。
- 目标目录须为会话初始工作区根目录（`agent.session.header.cwd ?? workingDirectory.defaultDirectory`）或其子目录：省略、`undefined`、空串与空白串复位至工作区根目录；其余输入先尝试解析为绝对路径（Windows 盘符、UNC、MSYS `/c/...` 与 POSIX 绝对路径），再尝试基于当前 `workingDirectory`（`workingDirectory.get(session)`）解析为相对路径（正/反斜杠、`.`、`..`），经规范真实路径校验拦截越界、外指符号链接与非目录目标，再由 `workingDirectory.set()` 提交。解析目标与调用前当前目录一致时返回 `"You are still in <cwd>. The workspace root is <workspace>."`；切至其他子目录返回 `"Working directory changed"`，回到工作区根目录返回 `"Working directory reset to workspace root"`（失败提示 `"The workspace root is <workspaceRoot>. New working directory must ..."`）。
- 启用时同时同步清理所有预设中 `bash` 与 `pwsh` 的 `workdir` 参数、描述中的 `workdir` 引导句以及 `execute`/`presentCall` 残留 `workdir` 入参。
- 通过 `src/tool-change-coordinator.ts` 与 `slimToolSchema` 协调共享 `bash`/`pwsh` 作用域影子，避免同作用域重名注册冲突；对 `bashInsteadOfPwsh` 在 `agent.ctx` 自有层挂载的 Git Bash `bash`，使用 `WeakMap` 可逆原地补丁清理并支持关闭后无损恢复。

### 工具变更协调

- 三个能力经 `src/tool-change-coordinator.ts` 共享按宿主 `agents` 服务隔离的协调状态：同一轮同步代码中的多次外部 `tools/change` 合批为微任务刷新，每项能力每批最多全量同步一次。
- 影子释放、注册、底层读取与 `tools.restrict` 写入包裹在屏蔽区间内；写入期间宿主同步发出的 `tools/change` 被三个能力共同忽略，跨能力事件回环为 0。
- 宿主其他 `tools/change` 监听者保持原有同步通知语义；`agent/created`、`agent/disposed` 与沙箱模式切换保持原有立即生效流程。
- 每个能力保留自身 `syncing` 防重入守卫，订阅释放时移除对应监听与回调；待执行微任务在行卸载后不再调用已释放的能力。
- 本行通过状态路由 `agentOptimization` 判断可用性并装卸 `client.agent-optimization.js` 配置面板分包，无其他前端界面。

## 行与路由

全部路由在 `/api/dsh-practical-tools/` 下，位于宿主的 `/api` 认证围栏内。

| 路由 | 行 | 说明 |
| --- | --- | --- |
| `GET /status` | 根行 | 各功能行是否可用 |
| `GET /agent-optimization/probe` | 根行 | 读取Agent优化运行时探针快照 |
| `POST /agent-optimization/probe` | 根行 | 环境变量开启时重置计数或执行真实工具写入压力动作 |
| `POST /sweep` | `widgets` | 直接永久删除未置顶与已归档会话，跳过运行中与已打开会话 |
| `GET /restart/info` | `widgets` | 当前进程标识与运行形态 |
| `POST /restart` | `widgets` | 重启服务或应用 |
| `GET /official-features` | `official-features` | 六项官方宿主功能的状态、受管行明细与 `disabledRows` 汇总 |
| `POST /official-features` | `official-features` | 写入 profile 停用或恢复一个官方宿主功能 |
| `GET /compaction-config` | `official-features` | 读取上下文压缩当前阈值与默认值 |
| `POST /compaction-config` | `official-features` | 通过宿主 `configEditor` 更新并热重载 `official-features` 行的压缩参数 |
| `GET /sidebar-file-tools/file` | `experience-optimization` | 读取任意宿主可读文本文件全量内容与版本标识 |
| `POST /sidebar-file-tools/file` | `experience-optimization` | 校验版本并原子写入手动保存后的文本内容 |
| `POST /sidebar-file-tools/ops/rename` | `experience-optimization` | 同目录重命名文件、文件夹或软链接，含工作区根保护与大小写重命名 |
| `POST /sidebar-file-tools/ops/create` | `experience-optimization` | 单级与 `/xx/xx` 多级路径原子新建文件或文件夹并补齐中间目录 |
| `POST /sidebar-file-tools/ops/delete` | `experience-optimization` | 永久删除文件、非空文件夹或软链接本身，保护工作区根目录 |
| `POST /sidebar-file-tools/ops/resolve` | `experience-optimization` | 解析相对路径、绝对路径与 Windows `/c/xx` 路径并识别文件或目录 |
| `GET /sidebar-file-tools/ops/list` | `experience-optimization` | 列出任意宿主可读目录（含工作区外目录）的直接子条目 |
| `POST /sidebar-file-tools/ops/search` | `experience-optimization` | 在任意宿主可读目录（含工作区外目录）内递归搜索文件名与相对路径，支持隐藏项、排除路径与 `.gitignore` |
| `GET /sidebar-file-tools/ops/clipboard` | `experience-optimization` | 读取宿主本机系统剪贴板中的文件与文件夹路径列表 |
| `POST /sidebar-file-tools/ops/paste` | `experience-optimization` | 复制文件与嵌套文件夹，自动生成不重名副本并拦截循环粘贴 |

路由注册用 `ctx.inject(['connection'], ...)` 加 `ctx.effect`，行被停用时注册随 fiber 释放。启动器与代次判断另需 `webServer`。

## 状态路由与前端装卸

前端产物属于根行：根行停用即整份浏览器半部下线，也不会再发出状态请求。

- `GET /status` 每次请求读取 `ctx.get('loader')`，用 `loader.entries()` 按行 id 找到条目，判断 `disabled`、fiber 是否处于 ACTIVE 以及合并行 `fiber.effectiveConfig` / `options.config` 中的子开关状态。
- 运行时条目 id 带组路径前缀，bundle 行是 `include:<行 id>`；查找先按完整 id，再按最后一段匹配。
- `FiberState` 在 cordis 中是 `const enum`，运行时没有值，代码按序号 2 比较。
- loader 不可用时全部状态字段回答 `null`；前端对 `null` 保持当前界面。
- 前端每 10 秒轮询一次，且只在页面可见时轮询；`visibilitychange`、`focus` 与配置面板保存成功后的 `dsh-practical-tools:refresh-status` 自定义事件会立即补一次。
- 浏览器端采用分级按需分包：首屏仅加载 `dist/client.js`；各界面块启用时通过宿主 `require.async('./client.<name>.js')` 拉取 `client.{sweeper,restart,perf-optimization,extend-turn-fork,official-features,agent-optimization,experience-optimization,widgets,sidebar-file-tools}.js`，其中 `client.perf-optimization.js` 导出 `installDisableTransitions` 与 `installKeepTerminalMounted` 两个独立挂载器按各自开关控制 fiber，`client.extend-turn-fork.js` 包装 `conversation.chat.node` 槽位 `turn-tail` 条目组件解锁全部已渲染 Fork 按钮；停用时取消在途挂载并经 `fiber.dispose()` 卸载，槽位注册、包装与样式随 fiber 回收，不需要刷新页面。
- 重型视图继续向下拆分：配置详情页按需拉取 `client.official-config.js`，目录浏览与草稿富预览按需拉取 `client.sft-dir-browser.js` / `client.sft-draft-preview.js`，正文编辑器与 Diff 视图按需拉取 `client.editor.js` 与单例核心 `client.cm-core.js`；10 个 CodeMirror 语言包拆为独立 `client.lang-*.js` 分包，编辑器以纯文本先挂载立即可交互，再异步热注入语法高亮并在加载失败时保持纯文本可用。

## 官方插件配置

本行在 `plugins.row.config` 面板内按顺序展示上下文压缩配置与关闭的插件配置两个区块，均采用 `@deepseek-ai/dsh-client-ui-primitives` 原生控件。

- 上下文压缩：启用时按本行 `config.compaction`（默认 `thresholdRatio: 0.4`、`retainRatio: 0.05`，写入时附带 `retainTail: true` 并清理已废弃字段）动态挂载宿主 `@deepseek-ai/dsh-compaction-basic`，保存后经 `configEditor.edit` 持久化并热重载。
- 官方宿主行开关：采用声明式宿主行配置表（`src/official-features/catalog.ts`），只管理直接引入 DSH 宿主层的安全行，不改写预设声明。

### 受管宿主行

| 功能 | 宿主行 | 条件停用行 |
| --- | --- | --- |
| `schedule` | `schedule`、`ui-schedule` | 否 |
| `plan` | `ui-plan` | 否 |
| `present` | `deliverable-file-references` | 否 |
| `harnessDevContext` | `harness-dev-context` | 否 |
| `mcpResources` | `mcp-resources` | 否 |
| `workspaceDependencies` | `workspace-dependencies` | 是 |

- `goal` 宿主行因被官方预设内的 `command-goal`/`tool-goal` 硬依赖而排除。
- `ui-user-questions` 与 `ui-deliverables` 保持独立，不列入受管清单。

### 持久化与条件行保护

- 停用与普通行恢复均调用宿主 `ctx.pluginManager.setPluginEnabled(entryId, enabled)`，在宿主文件锁与 HMR 串行队列内更新当前 profile 的 `cordis.patch.yml` 并热重载。
- 对标记 `conditional: true` 的行（`workspace-dependencies`），恢复启用时在 `hmr.runExclusive` 内仅从 `cordis.patch.yml` 删除显式 `disabled: true` 覆写并触发 `hmr.reconcileProfile()`，回归 bundle 原始 `!!js` 条件表达式，避免写入 `disabled: false` 引发缺少 `source` 的校验错误。
- 停用本行或卸载本包后仅释放路由，已写入 profile 的禁用项保持原样。

### 状态判定

- 结合 `loader.entries()` 的真实运行状态与 `cordis.patch.yml` 显式禁用集合，将每条受管行归为 `active`、`disabled`、`conditional-off` 或 `missing`。
- 任一条受管行处于 `active` 时该功能开关为开；全部行处于 `conditional-off` 或 `missing` 时标记 `unavailable: true`。
- 所有 `status === 'disabled'` 的受管行 id 汇总输出在 `disabledRows` 字段供面板展示。

## 各功能机制

### 清理会话

- 面板从 Workspace 与会话列表读取数量：未置顶、未归档且未受保护的会话数，已归档且仍有日志的会话数。
- 会话列表读自 `ctx.sessions.list`；`ctx.sessions` 是服务本身，列表挂在它的 `list` 上。
- 清理合并请求传入的 `ids` 与 `workspaceRegistry.archivedSessionIds`，跳过 `keepIds` 与 `workspace/session-activity` 瀑布返回活动项的运行中会话，随后直接调用宿主 `workspaceRegistry.deleteSession(id)` 永久删除会话、后代（子代理与侧栏分支）及持久化记录与注册表索引。
- `keepIds` 是受保护的会话，主机侧永不处理：`retainedBy` 中 `mainView`、`sidebarChat`、`sidebarView` 任一大于 0 即为打开，再沿 `parentId` 并入全部祖先。
- `deleteSession` 返回的已删除后代 id 在同批内自动去重；遇到 `SessionAlreadyOwnedError`（写句柄仍被占用）计入 `deferred`。
- 删除是永久的，所以按钮需要两次点击确认。

### 清理推理块

- 注册一条消息投影 `plugin:dsh-plugin-practical-tool-bundle/reasoning-reset`。
- 在 `agent/request-finish`（且 `reason.kind === 'error'`、未中止）里识别两类 400：签名属于另一段对话、加密内容无法解密。命中后写入一条记录（列出要改写的 assistant 消息序号）并返回 `{ kind: 'retry' }`。
- 投影只改模型可见历史：去掉 reasoning 块，并丢弃 `source.replayState`。日志与用户看到的对话不变。
- 每个 turn/step 最多处理一次，避免与循环互相触发。

### Claude 技能

- 从会话 cwd 向上找含 `.git` 的目录作为项目根，扫描 `.claude/skills` 下的 `<name>/SKILL.md` 与扁平 `<name>.md`。
- frontmatter 提供名称、描述、路由文本、元数据与两个调用开关；缺描述或名称非法的技能被跳过。
- 注册为 rank 150 的只读 provider，来源名 `claude`；`fs.watch` 在文件变化后刷新技能目录。

### 重启

- 网页场景：写重启计划（入口、argv、cwd、端口、日志路径），detached 启动 `assets/launcher.cjs`，600ms 后退出当前进程；launcher 等旧进程释放端口再启动新进程。
- 桌面场景：生成 VBS 交给 `explorer.exe`，由它在应用进程树之外关闭应用并重新启动。
- 页面轮询 `/restart/info`，`pid` 或 `startedAt` 变化即刷新；超过阈值进入「较慢」提示并继续轮询。

### 性能优化

- 前端分包启用时向 `<head>` 注入 `<style id="dsh-perf-optimization-style">`，关闭左右侧边栏开关期间的渐变与过渡动画：
  - 主框架与手柄：`div:has(> [data-rightbar-col])[data-animating]` 与 `> [data-side]` 禁用列宽及手柄位置过渡；
  - 窄屏抽屉：`[data-sidebar-drawer]` 下的 `[data-sidebar-mask]` 与侧栏列 `div:has([data-sidebar-toggle])` 禁用遮罩透明度与抽屉位移动画；
  - 左侧边栏：`[data-sidebar-animating]`、`[class*="fading"] > *` 禁用宽度与收起渐隐过渡，`[class*="wide"]`、`[class*="railIn"] *` 禁用展开透明度渐显（`wide-in`）与窄轨切入动画；
  - 右侧边栏：`[data-sidebar-right-panel]` 内 `[data-dockkit-host="dock"]`、`[data-dockkit-empty]`、`[data-dockkit-divider]` 禁用停靠滑动过渡。
- 停用或卸载时移除 `<style id="dsh-perf-optimization-style">`，恢复宿主默认渐变与过渡。
- 通过 `ctx.inject(['sidebarRightTabs'], ...)` 读取宿主可选注册表，为 `terminal` 标签页定义写入可配置的 `keepMounted: true`，并订阅注册表变化为晚注册或热重载的定义补写；宿主已设为 `true` 时保持原值。
- 停用「性能优化」行或卸载插件时取消订阅并将修改过的定义恢复为原属性描述符；注册表接口缺失、定义不可扩展或属性不可写时跳过并输出警告日志。

### 非正常结束 Turn 允许 Fork

- 前端分包 `client.extend-turn-fork.js` 通过 `ctx.slots.subscribe('conversation.chat.node', ...)` 定位 `options.key === 'turn-tail'` 的宿主条目并可逆包装其 `component`，保留宿主原有 `renderSlot` 子槽位（`conversation.chat.turnTail`、`conversation.chat.assistant-actions`）、用量面板、8 语言字典与显隐规则，不新增或删减任何 Fork 入口位置。
- 包装层清除 `node.data.branchUnavailable` 标记，并通过 `WeakMap` 缓存的 `ChatSnapshot` 投影仅将 `nodes.get()` 返回节点的 `anchorSeq` 置为 `-Infinity`，解除 `hasLaterChatNode` 导致的按钮置灰禁用限制。
- 对 `reason.kind === 'interrupted'` 的 Turn，优先以 `turn/end.seq` 调用 `uiWorkspace.forkSession`；若冷读合成事件未落盘导致失败，跳过末尾合成 `turn/end`、`step/end` 与 `interrupted-tool-result-*` 并以最后一个真实已落盘事件序号重试分叉并打开子会话。
- 关闭「体验优化」中 `extendTurnFork` 开关或停用整行时，还原宿主原组件并刷新槽位版本，立即恢复 DSH 原生禁用行为。

### 侧栏能力增强

- 隐藏项默认开启：`hidden-files.ts` 通过 `ctx.slots.entries('sidebar.right.pane.tab')` 读取宿主 `setSearchPreferences` 为未手动关闭的工作区开启 `showHidden`，订阅工作区与会话变动同步新工作区，并记录单工作区手动关闭选择；`collectKnownCwds` 收集工作区快照、会话初始 `cwd` 与 `workingDirectory` 投影（涵盖 `projectionsBySession`、`byId.projectionValues` 与实时会话绑定）并按 `workspaceKey` 去重。
- 正文编辑与草稿持久：向宿主 `ctx.documentPreviews` 注册 `loading: 'renderer'` 正文渲染器（并保留兜底槽位覆盖），避免磁盘变更与保存触发宿主 `loading` 或卸载重挂；草稿状态集中在模块级 `SidebarDraftStore` 中持久保存，按当前内容与磁盘内容实时判定未保存状态，并通过 `sidebar.right.pane.tab.title` 在文件图标左侧原生渲染实心圆点；未保存态点击顶栏「Markdown / HTML / SVG / CSV」按钮可直接原地实时渲染临时草稿（Markdown 复用宿主 `MarkdownText`），切回编辑态完整保留光标与撤销栈。`line-navigation.ts`、`markdown-line-map.ts` 与 `markdown-line-highlight.tsx` 结合宿主 `tab.navigation.revision`、`params.line` 与 `tab.signal` 协调对话区文件行号跳转：导航状态以 `(tabId, resourceAddress)` 复合键隔离不同会话同序号标签页与同文件副本标签页，并在 `tab.signal` 中止或新生命周期换绑时自动清理；代码/纯文本文件与处于源码编辑态的 Markdown 文件等待正文加载与编辑器就绪后将目标行滚动至视口顶部（`y: 'start'`）并以 `--dsw-alias-interactive-bg-hover-accent` 双关键帧 2 秒渐隐高亮；未打开标签页的 `.md`/`.markdown` 文件由宿主默认以渲染态打开，已打开的 `.md`/`.markdown` 标签页沿用当前展示格式，宿主渲染态通过 `sidebar.right.tab.document.action` 零 UI 控制器、草稿渲染预览态通过 `preservePreview` 在渲染容器内按源码结构定位块/列表项/表格行/代码行/frontmatter 并滚顶高亮（超长文件自动触发滚动分页，渲染正文未挂载时在有限动画帧内重试且成功高亮后才提交 `revision`），重复点击同行号立即重启淡出动画，切换 Tab 重挂不误触发。`installViewerMenuCoordinator` 通过 `[data-rightbar-col]` 及其父容器浅层观察感知右侧栏挂载与重建，并在 `document.body` 直接子节点浅层捕获顶层门户弹层。
- 选区信息：`selection-info.ts` 按 Unicode 码点统计主选区文本字数并格式化 1-based `L行:C列-L行:C列` 范围；`editable-document.tsx` 在 `onSelectionChange` 入口更新选区摘要，在工具栏语言标签紧邻右侧、操作按钮左侧以主文本色与较重字重展示中文 `N字, L行:C列-L行:C列` 或英文 `N chars, L行:C列-L行:C列`，空选区、切换文件与临时草稿渲染态隐藏，窄宽度单行省略。
- 统一保存与关闭保护：`Ctrl/Cmd+S`、保存图标、「保存更改」弹窗的「保存并关闭」与 Diff 保存全部收敛至 `requestUnifiedSave`；无改动静默跳过，遇磁盘冲突统一原地切换为「取消 / 覆盖 / 打开 Diff」确认框（复用同一模态遮罩容器无闪烁）。「打开 Diff」在当前面板直接新开独立 Diff Tab（不分栏），左侧在红色差异块之外通过独立操作列（字号继承正文）提供向右箭头整行替换并支持 `Ctrl/Cmd+Z` 撤销，且原编辑 Tab 内容变化时 Diff 左侧草稿实时联动更新。
- 注释切换：编辑态提供 `Ctrl/Cmd+/`、`Ctrl/Cmd+?` 与 `Ctrl/Cmd+Shift+/` 切换当前行或选区覆盖行注释；行注释按选区独立判断添加或取消，跳过空行并保留每行缩进。注释语法按语言扩展优先、文件路径回退解析，覆盖全部可编辑后缀、`.env` 等隐藏配置文件与 `Dockerfile`；无行注释语法时按块注释包裹选中文本或当前行，纯文本保持原样；只读视图、渲染预览与 Diff 只读面板不修改内容，单次操作可撤销。桌面端宿主会优先分发 `shortcuts.open` 命令，`host-shortcut-bridge.ts` 在该命令有效绑定为注释键位时包装其 `resolve`，焦点位于已注册的编辑器 `.cm-content` 正文且无模态弹窗时转交 `editor-shortcut-bridge.ts` 注册的注释切换回调并消费按键，只读与无注释语法文件静默消费；焦点位于编辑器外时保持宿主默认，停用、宿主改绑或重注册命令后还原原实现。
- 正文字号联动：`font-size.ts` 直接向页面注入绑定宿主 `--dsh-content-font-size`（自适应行高 `1.6`）的样式，仅作用于右侧文档正文区域。
- 悬停引用：`hover-mention.ts` 通过纯 CSS 伪元素挂载在文件树文件与文件夹行的主操作元素（`button::after` / `span::after`）紧邻名称右侧展示 `@`，竖直内边距为 0、字号继承文件名字号并以 `align-self: stretch` 顶满操作区高度，由文档级 `pointermove` 与 `pointerout` 热区检测（纵向覆盖整行高度并加宽水平命中区）在指针悬停 `@` 自身时切换宿主成功色令牌；点击在文档捕获阶段按热区坐标拦截并读取行所属 `[data-sidebar-right-session]` 会话，复用宿主 `sessions.binding` 与 `conversation.input.for` 的 `canInsertReferences`、`addReferences` 与 `focus`，在光标处写入与原生右键「添加到对话」一致的引用芯片并保持选区不变。
- 选中文本引用与点击跳转：`text-quote-popover.ts` 在文件无未保存修改时监听代码编辑态与 Markdown 渲染态的非空选区，展示与宿主 `dsh-message-quotes` 风格一致的「引用文本 / Quote text」浮窗；点击时通过 `text-quote-format.ts` 生成带绝对路径与 1-based 行列的引用 `[<绝对路径> <起始行>:<起始列>-<结束行>:<结束列>](<转义文本>)`，借 `addReferences` 插入原子引用芯片（标签展示 `<文件名> <起始行>:<起始列>-<结束行>:<结束行>`，与宿主 `@` 芯片保持一致）；`text-quote-integration.tsx` 注册非键盘触发 `inputTriggers` 源（`dsh-sft-text-quote`）、`uiConversation.userText` 规则与 `conversation.user.text.node` `ReferenceChip` 渲染器，点击输入框或已发送消息中的引用芯片均经 `text-quote-jump.ts` 复用已有 Tab 打开文件、切至代码模式并按钳制后的 1-based 行列范围滚动选中。
- 文件树操作与路径栏跳转：通过宿主 `ctx.contextMenus.register` 为 `file` 与 `directory` 目标注册新建文件、新建文件夹、复制、粘贴、重命名与删除，直接复用 `@deepseek-ai/dsh-client-ui-primitives` 的 `Input`、`Modal`、`Button`、`PathLabel` 与线性图标。`folder-open.ts` 在文档捕获阶段跟踪 `contextmenu` 与 `keydown`（`ContextMenu`、`Shift+F10`）手势来源，`context-menu.tsx` 仅在来源匹配右侧文件树文件行（`li[data-files-entry="file"][data-files-path]`）、目录行（`li[data-files-entry="directory"][data-files-path]`）或文件树/目录浏览页根目录路径栏（`[data-files-page], [data-dsh-sft-dir-page]` 内 `[data-files-path]:not([data-files-entry])`，含空白区域转发）时返回操作项，排除对话区 Markdown 文件链接（`.GRA1Wq_fileMention.GRA1Wq_fileLink`）、工具调用行、引用芯片与文档预览路径栏等非文件树目标。上方 `[data-files-path]:not([data-files-entry])` 与 `[data-textpreview-path]` 常驻展示两态轻量输入框，支持直接选中复制与回车跳转并在提交、取消、失焦、聚焦偏离或路径变化时重置为当前路径（对 Windows 盘符与 UNC 路径统一归一化为 `\` 展示以消除宿主 `stat` 返回前后的斜杠跳变）；会话当前目录经 `session-cwd.ts` 按宿主 `workingDirectory` 投影优先、初始 `cwd` 回退解析，路径栏、工作区根目录保护、目录浏览与文本引用统一使用该目录。目标为非默认工作区的有效目录时，通过 `dsh-sft-dir-browser` 扩展 Tab 复用宿主 `sidebar.files.tree` 工厂呈现目录树并缓存展开态、搜索态与静默刷新，浏览树（`buildDirBrowseTreeState`）与搜索结果树（`buildDirSearchTree`）按 `showHidden` 过滤隐藏条目并对传入工厂的可见条目仅传递 `meta: { kind }`，使 `.` 开头文件与文件夹以与宿主原生 `files` Tab 一致的原色展示；其顶栏与原生 `files` Tab 同步提供常驻路径输入框、刷新、搜索切换（`dir-search-bar.tsx`、`dir-search-model.ts` 与后端 `/ops/search` 纯 Node 递归搜索，支持 `.gitignore`、排除规则、隐藏项开关与 `highlight` 高亮结果树）以及外部应用打开拆分按钮（`dir-open-in-app.tsx` 消费宿主 `open-in-app/*` 路由并共享 `localStorage['dsh.open-in-app.choice']`）。重命名同步迁移 `SidebarDraftStore` 并通过 `replaceTab` 原地替换关联 Tab；删除联动关闭关联 Tab 并沿用未保存关闭确认保护。聚焦文件树且非文本输入态时支持 `F2`、`Delete` 与 `Ctrl/Cmd+C/V`，空白区域支持右键根目录菜单与聚焦粘贴；原生 `files` Tab 与 `dsh-sft-dir-browser` Tab 均支持 `Ctrl+F`（macOS `Cmd+F`）展开并聚焦当前 Tab 搜索框（含顶栏路径栏失焦复位与多分栏隔离），编辑器、终端、弹窗与对话区保持原有快捷键行为。子文件夹行右键菜单提供「在新tab打开」，Ctrl/Cmd+左键点击同样触发；当前会话已有该目录的目录浏览 Tab 时聚焦已有 Tab，否则经 `/ops/resolve` 校验目标后新建；文件行、工作区根目录与页面顶部路径标签不提供该操作。
- Shell 卡片输入与快捷键增强：`terminal-shortcuts.ts` 在文档捕获阶段拦截焦点位于 `[data-sidebar-terminal]` 内 `.xterm` 的按键事件，通过非冒泡 `copy` 事件探测 xterm 真实选区文本，借非冒泡 `mousedown` 与 `mouseup` 清除选区，以 `.xterm-helper-textarea` 的 `readOnly` 属性判定终端可写态，并由 `terminal-input-model.ts` 纯函数模型结合 `DomRenderer` 视口行（`.xterm-rows`）、光标（`.xterm-cursor`）与选区矩形（`.xterm-selection`）解析活动提示符边界、Unicode 列宽偏移与软/硬换行。Windows/Linux 下 `Ctrl+C` 有选区时复制并保留选区（按住未松键期间抑制重复事件防止误发中断、所选文本仅由点击或后续编辑清除）、无选区时放行 `^C` 中断，`Ctrl+Shift+C` 仅复制；`Ctrl+V` 与 `Ctrl+Shift+V` 在可写态（含按住产生的重复按键事件）每次按键均仅停止事件传播让浏览器原生 `paste` 直接交由 xterm 完成换行归一化与括号粘贴，若同轮宏任务未触发原生 `paste` 再降级读取 `navigator.clipboard.readText()` 派发合成 `paste`，粘贴完成后按 `planTerminalPasteCompletion` 计划派发空 `paste` 清除 readline 活动选区高亮并清空隐藏输入框残留；macOS 下 `Cmd+C`/`Cmd+V` 负责复制粘贴（`Cmd+V` 同样响应重复按键事件）并保持 `Ctrl+C` 中断。在可写非全屏命令行提示符编辑态下，支持选中当前命令文本后按 `Backspace`/`Delete` 直接删除以及键入字符或粘贴时先删选区再替换（命中历史输出或提示符前缀时仅清除选区），多行或折行命令按 `↑`/`↓` 先行内上下移动光标（保留粘性列号）并在首行/末行边界放行切换历史命令，退格到达提示符起点时阻断越界删除以防止粘贴英文或中文多字节文本后误删 `$ `，并以 `TerminalUndoStack` 配合差分序列（含换行文本走括号粘贴）提供 Windows/Linux `Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`（macOS `Cmd+Z` / `Cmd+Shift+Z`）撤销重做，撤销/重做每次按键（含按住重复事件）推进一次，连续请求由 `TerminalUndoDispatcher` 基于上一请求的预期命令快照计算差分以适配终端回显滞后，新编辑、粘贴、点击、提交、中断或历史切换时清除预期；运行态与 TUI 下 `Ctrl+Z` 与方向键放行原生行为。只读或已退出终端允许复制并禁止写入，停用该行时注销全部监听与回退定时器。
- Windows 终端 UTF-8 自动注入：`src/sidebar-file-tools/index.ts` 通过 `ctx.inject(['subprocess'], ...)` 与 `ctx.effect` 挂载 `installTerminalUtf8Bridge`，在 Windows 上包装宿主 `ctx.subprocess.spawnTerminal`；当传入环境与进程环境中 `LANG`、`LC_ALL`、`LC_CTYPE` 均未设置为有效非默认区域（或 `LANG` 为 `C`/`POSIX`）且调用方未显式声明 `LANG` 墓碑时，自动补全 `LANG=C.UTF-8`（按 Windows 环境变量名大小写无关匹配），使侧栏直接启动 Git Bash 或在默认终端内启动 `bash -i` 时启用 `readline` UTF-8 多字节退格编辑；行停用或卸载时通过引用相等校验还原宿主原实现。

## 依赖复用

| 归属 | 放在 | 打包 |
| --- | --- | --- |
| 宿主提供 | `devDependencies` 与 `peerDependencies` | `tsdown.config.ts` 的 `neverBundle` 保持 external |
| 插件自备 | `dependencies` | 列入 `alwaysBundle`，打进对应入口 |

`yaml` 属于插件自备，打进 `dist/experience-optimization.mjs` 与 `dist/official-features.mjs`。

## 打包与发布

- `files` 决定包内容：`dist`、`cordis.patch.yml`、`locale/*.json`、`rows`、`assets/*`、`icon.svg`、`README.md`。
- `pnpm run release` 依次运行 `pnpm check`、`pnpm format`、`npm version patch`、`scripts/release-archive.mjs`，然后 push 分支与 tag。
- CI 收到 tag 后用 npm trusted publishing 发布。
