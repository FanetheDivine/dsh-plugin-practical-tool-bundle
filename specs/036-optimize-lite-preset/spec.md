# Feature Specification: 简洁模式优化、工具 Schema 精简行与官方功能开关重构

**Feature Branch**: `feat/036-optimize-lite-preset`

**Created**: 2026-12-01

**Status**: Approved

**Input**: 优化简洁模式预设（`preset-lite`）、新增独立工具 Schema 精简功能行，并重构「官方功能开关」：1) 精简 `codex-behavior` 行为提示词；2) `preset-lite` 的 `tool-fs` 设置 `readLimit: 300`；3) 新增独立可开关的功能行，始终清理 `bash`/`pwsh`/`edit`/`write` 的 `sandbox_permissions`/`justification` 参数并精简 `bash`/`pwsh` 顶层描述；4) 「官方功能开关」改为直接写入 profile 的 `cordis.patch.yml`，只管理直接引入 DSH 宿主层的 6 项安全功能，移除预设子行改写与独立存储域，并在配置页明确展示每项的实际变更内容、局限范围、受管行状态及已禁用行汇总；5) 在 `README.md` 记录始终清理沙箱参数的已知风险与去除 `bash` 的 `description` 入参字段的预期功能说明。

## 调研与实机测试结论

在临时隔离 profile（`dsh` `0.2.2-rc.5`、`@deepseek-ai/dsh-base` + `@deepseek-ai/dsh-web-app`、mock provider、HMR live）上，通过 `ctx.pluginManager.setPluginEnabled(entryId, enabled)` 逐组停用、重启用、重启宿主并核对 `cordis.patch.yml`、`agentPresets.list()` 与 `standard` 预设组装结果。

### 插件行分类与处理方式

#### 1. 直接引入 DSH 的宿主层插件行

「官方功能开关」只管理直接引入 DSH 宿主层的安全行，通过写入 profile `cordis.patch.yml` 持久禁用。

| 功能项 | 宿主行 id | 模块名 | 处理方式 | 实际效果（实测） | 风险与边界（实测） |
| --- | --- | --- | --- | --- | --- |
| 自动化任务（`schedule`） | `schedule`、`ui-schedule` | `dsh-schedule`、`dsh-client-ui-schedule` | 纳入开关 | 停用定时任务服务与任务页面；预设中的 `tool-schedule` 因软等待 `schedule` 服务而自动失效，4 个 `schedule_*` 工具与 `tool:schedule` 段一并消失 | 4 个官方预设全部健康 |
| 计划界面（`plan`） | `ui-plan` | `dsh-client-ui-plan` | 纳入开关 | 隐藏输入框的计划模式界面入口 | 仅影响界面；`standard`/`ptc`/`cordis` 预设内声明的 `/plan` 与 `exit_plan_mode` 工具保持可用 |
| 交付文件引用（`present`） | `deliverable-file-references` | `dsh-deliverable-file-references` | 纳入开关 | 移除 `ui:deliverable-file-references` 系统提示词段；保留变更文件卡片（`ui-deliverables`） | 仅影响提示词；`standard`/`ptc`/`cordis` 预设内声明的 `present` 工具保持可用 |
| DSH 开发上下文（`harnessDevContext`） | `harness-dev-context` | `dsh-harness-dev-context` | 纳入开关 | 移除 `harness:source` 与 `app:web-surface` 两段系统提示词及对应运行时上下文 | 仅影响扩展 DSH 自身源码时的自动上下文提示 |
| MCP 资源工具（`mcpResources`） | `mcp-resources` | `dsh-mcp-resources` | 纳入开关 | 移除 `mcp-resource-servers` 段落，以及 `list_mcp_resources`、`list_mcp_resource_templates`、`read_mcp_resource` 三个工具；保留 MCP Server 与普通 MCP Tools | 仅影响 MCP Resources 协议能力 |
| 内置运行环境路径（`workspaceDependencies`） | `workspace-dependencies` | `dsh-tool-workspace-dependencies` | 纳入开关 | Desktop 环境下隐藏 `load_workspace_dependencies` 工具 | 非 Desktop 环境（无 `DSH_PRIMARY_RUNTIME`）默认按 `!!js` 条件停用；恢复启用时须清除 profile 覆写，避免写入 `disabled: false` 引发 `ValidationError: $.source missing required value` |
| 目标（`goal`） | `goal`、`goal-round-driver`、`ui-goal` | `dsh-goal`、`dsh-goal-round-driver`、`dsh-client-ui-goal` | 从开关移除 | — | 实测停用 `goal` 宿主行后，`standard`/`ptc`/`cordis` 因 `command-goal`/`tool-goal` 硬依赖 `goals` 服务全部变为 `broken`，无法新建会话 |
| Web 面默认停用的宿主行 | `tool-todo`、`plan-mode`、`tool-goal`、`command-goal` | 对应同名包 | 从开关移除 | — | 在 `dsh-web-app` 层已为 `disabled: true`；对其调用启用会误写 `disabled: false` |

#### 2. 预设内引入的子行（`preset-*` 的 `config.plugins`）

「官方功能开关」不再改写任何预设声明；官方预设（`standard`/`ptc`/`cordis`）保持原样，简洁模式（`preset-lite`）在自身声明中直接不包含这些子行。

| 预设子行 | 模块名 | 在 `preset-lite` 中 | 在官方预设中 | 说明 |
| --- | --- | --- | --- | --- |
| `tool-schedule` | `dsh-tool-schedule` | 不包含 | 保留 | 软等待 `schedule` 服务，关闭宿主行 `schedule` 时自动失效 |
| `command-goal`、`tool-goal` | `dsh-command-goal`、`dsh-tool-goal` | 不包含 | 保留 | 硬依赖 `goals` 服务，决定宿主行 `goal` 不可停用 |
| `tool-todo` | `dsh-tool-todo` | 不包含 | 保留 | 纯预设工具，不纳入宿主行开关 |
| `planning` / `plan-mode` | `dsh-plan-mode` | 不包含 | 保留 | 独立运行于预设作用域，宿主行 `ui-plan` 仅影响界面 |
| `present` | `dsh-tool-present` | 不包含 | 保留 | 独立运行于预设作用域，宿主行 `deliverable-file-references` 仅影响提示词 |

### 重启与持久化实测结果

- 写入 `cordis.patch.yml` 的 `disabled: true` 在全新重启后（未加载任何第三方插件）继续生效。
- 关闭上述 6 项安全功能后，`standard`/`ptc`/`minimal`/`cordis` 四个预设全部健康无 `broken`，`standard` 工具数从 40 降至 36（4 个 `schedule_*` 消失），`harness:source`、`app:web-surface`、`mcp-resource-servers`、`ui:deliverable-file-references`、`tool:schedule` 全部消失。
- 停用「官方功能开关」行或卸载本包后，已写入 profile 的配置保持原样。

## Open Decisions

无。

## Clarifications

### Session 2026-12-01

- [原则确认] Q: 对参考建议的采纳边界？ -> A: 坚持做减法，不替换或合并官方工具契约；排除 `edit` 数组参数、`job_*` 合并、`skill`/`skill_search` 合并、`subagent`/`send_message` 合并、`grep` 重写、统一错误标签与自定义护栏；`bash` 引擎由用户自行通过 `dsh-bash-native` 处理，`create_worktree` 由用户自行关闭。
- [粒度确认] Q: 工具与提示词裁剪的粒度？ -> A: 优先以 DSH 插件行（preset 子行与宿主独立行）为粒度做增删、配置调整与整行停用。
- [确定项] Q: 核心改造清单？ -> A: 1) 精简 `codex-behavior`；2) `preset-lite` 的 `tool-fs` 设置 `readLimit: 300`；3) 「官方功能开关」新增 `harness-dev-context`、`mcp-resources`、`workspace-dependencies`。
- [D-001] Q: 是否在简洁模式完全接管系统提示词（`persona.complete: true`）？ -> A: 保持现状，继续复用保留模块的官方工具提示词段。
- [D-002] Q: 工具 Schema 裁剪范围、触发条件与归属位置？ -> A: 独立为本包的一个可单独开关的插件功能行，不绑死在 `preset-lite` 中。启用该行后，对全部原生工具模式（native）会话始终生效，无论会话权限模式为何（`read-only`、`workspace-write`、`danger-full-access`）均不做权限条件判断：1) 从 `bash`、`pwsh`、`edit`、`write` 的模型可见 Schema 中移除 `sandbox_permissions` 与 `justification` 参数；2) 精简 `bash` 与 `pwsh` 工具顶层 `description`，移除沙箱升级与冗长平台说明，保留核心执行规则；保留 `bash`/`pwsh` 的 `description` 入参字段不变，工具执行逻辑保持官方原样。停用该行后恢复官方原始 Schema；PTC 等自定义执行器预设自动跳过。
- [D-003] Q: 精简后的 `codex-behavior` 文案方向？ -> A: 压缩为两段英文（简洁行动更新 + 证据闭环与止损收敛）：日常小步直接行动、多步耗时操作前最多一句说明；保留止损收敛核心规则并新增“未经本回合真实验证输出不得宣称修复或通过”的证据闭环规则。
- [文档补充] Q: README 需要明确哪些额外说明？ -> A: 1) 在 `README.md` 明确说明：启用工具 Schema 精简行后，无论当前会话权限模式为何，均始终清理 `sandbox_permissions` 与 `justification` 参数及对应描述，作为已知风险提示；2) 在 `README.md` 将「去除 `bash` 的 `description` 入参字段」列为后续预期功能（planned feature，本次不实现）。
- [D-004] Q: 「官方功能开关」改为直接修改 profile 配置（`cordis.patch.yml`）并展示禁用行的具体边界？ -> A: 1) 只管理直接引入 DSH 的宿主行，直接写 profile，彻底移除运行期 preset 改写、`storageDomain` 与内存快照；2) 停用本行或卸载本包后保留 profile 中的禁用配置；3) 面板展示每个功能项下的受管行 id 与状态，并汇总列出当前全部被禁用的受管行 id；4) 底层采用声明式宿主行配置表驱动，便于后续扩充。
- [D-005] Q: 基于实机测试结果，最终受管宿主行清单与面板文案要求？ -> A: 选定 6 项完全安全的官方宿主功能：`schedule`（`schedule`、`ui-schedule`）、`plan`（`ui-plan`）、`present`（`deliverable-file-references`）、`harnessDevContext`（`harness-dev-context`）、`mcpResources`（`mcp-resources`）、`workspaceDependencies`（`workspace-dependencies`），彻底移除 `goal` 与 `task`；配置页 UI 中每个开关项须明确写清「实际改变了什么」与「改不了什么」（如 `plan` 仅隐藏界面、改不了三个官方预设内置的 `/plan` 与 `exit_plan_mode` 工具；`present` 仅关提示词、改不了预设内置的 `present` 工具）。

## Review Record

- 2026-12-01 | Decision: Approved | Scope: current full document | Open items: none | Risks: 独立 Schema 精简行启用后无论权限模式均始终隐藏 `sandbox_permissions`/`justification`，受限模式下模型不会主动发起单次沙箱提权重试；停用「官方功能开关」行后写入 profile 的禁用配置保持原样；实机已验证 6 项安全宿主行不破坏官方预设且保护 `workspace-dependencies` `!!js` 条件表达式。用户同时授权自主推进规划、实现与完整真机测试。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 简洁模式获得精简静态行为提示词与合理读文件上限 (Priority: P1)

用户新建会话选择「简洁模式」，获得精简的两段英文行为提示词（简洁行动更新、证据闭环与止损收敛），同时 `read` 工具默认与单次上限为 `300` 行，避免一次读取过多代码稀释注意力。

**Why this priority**: 直接降低每轮上下文噪音、抑制模型虚报“已修复/已通过”，且完全复用宿主既有配置与提示词机制。

**Independent Test**: 新建简洁模式会话发送消息，检查请求的系统提示词中 `codex-behavior` 文本与顺序，并对超过 300 行的文件执行默认参数 `read`，确认返回前 300 行与分页继续提示。

**Acceptance Scenarios**:

1. **Given** 已安装本包，**When** 新建简洁模式会话并检查系统提示词，**Then** 系统提示词保留官方保留模块的工具指引段，不含 `{{model}}` 插值，并在 persona 之后、工具规则之前包含精简后的两段英文行为提示词（含证据闭环与止损收敛规则）。
2. **Given** 同一简洁模式会话连续运行多轮，**When** 对比各轮系统提示词，**Then** 系统提示词前缀逐字静态一致。
3. **Given** 简洁模式会话对超过 300 行的文本文件调用不带 `limit` 的 `read`，**When** 工具返回结果，**Then** 返回前 300 行内容并附带总行数与 `offset=301` 的续读提示。

---

### User Story 2 - 独立功能行始终裁剪冗余工具 Schema (Priority: P1)

用户可在 Plugins 页单独开关本包新增的「精简工具 Schema」功能行。启用后，对原生工具模式（native）会话（包括简洁模式、标准模式等）始终裁剪 `bash`、`pwsh`、`edit`、`write` 中的 `sandbox_permissions` 与 `justification` 参数，并精简 `bash` 与 `pwsh` 的顶层 `description`；停用该行后恢复官方原始 Schema。

**Why this priority**: 独立成行后与简洁模式解耦，用户可在任意原生预设下享受精简 Schema，也可以在需要沙箱提权重试时于 Plugins 页一键关闭该行。

**Independent Test**: 启用该行后分别在简洁模式与标准模式新建会话，读取请求头中的工具 Schema 与参数定义并实际调用 `edit`、`write` 与 shell 工具；停用该行后再新建会话验证恢复官方原始 Schema；验证 PTC 模式会话不被破坏。

**Acceptance Scenarios**:

1. **Given** 已启用本包的「精简工具 Schema」功能行，**When** 在简洁模式或标准模式新建会话（无论权限模式是 `read-only`、`workspace-write` 还是 `danger-full-access`）并读取工具 Schema，**Then** `bash`、`pwsh`、`edit`、`write` 的参数定义中均不含 `sandbox_permissions` 与 `justification` 字段。
2. **Given** 同上，**When** 检查 `bash` 与 `pwsh` 的顶层 `description`，**Then** 描述仅保留核心执行规则（独立进程、`workdir` 替代 `cd`、先写 `description` 再写 `command`、删除或移动前核对绝对路径、受管 `DSH_*` 环境变量、长输出截断与完整日志路径），不含沙箱拒绝/升级说明与 Windows 沙箱受限细节。
3. **Given** 同上，**When** 检查 `bash` 与 `pwsh` 的 `parameters`，**Then** `description` 入参字段保留为必填项，其余非沙箱参数（`command`、`timeoutMs`、`workdir`、`run_in_background` 等）保持官方原样；工具实际执行、并发调度、取消与前端卡片渲染正常。
4. **Given** 会话运行过程中切换权限模式，**When** 检查前后两轮工具 Schema，**Then** 工具 Schema 保持完全一致，不因权限切换触发工具列表变更。
5. **Given** 会话选择使用自定义执行器的预设（如官方 `ptc` 预设），**When** 新建会话并读取工具列表，**Then** PTC 执行器（`run_code` 与生成 SDK）正常运行。
6. **Given** 用户在 Plugins 页停用「精简工具 Schema」功能行，**When** 新建会话并读取工具 Schema，**Then** 工具 Schema 恢复为宿主官方原样（包含 `sandbox_permissions`、`justification` 与原始 `bash`/`pwsh` 描述）。

---

### User Story 3 - 官方功能开关直接写入 profile 并清晰展示变更范围与被禁用行 (Priority: P1)

用户在 Plugins 页打开本包「官方功能开关」配置页，通过持久化写入当前 profile 的 `cordis.patch.yml` 逐项开关 6 项安全的直接引入 DSH 宿主行功能。面板上每一项都清楚写明「关闭后实际改变什么」以及「改不了什么」（如与官方预设耦合的工具），并在该项下方列出对应宿主行 id 与状态；同时在面板汇总展示当前全部被禁用的受管行 id。

六项受管官方宿主功能：
1. **自动化任务**（`schedule`、`ui-schedule`）：关闭后定时任务停止运行、任务页面隐藏，且各预设中的 4 个 `schedule_*` 工具因缺少服务一并失效；已有定时任务数据保留。
2. **计划界面**（`ui-plan`）：关闭后隐藏输入框的计划模式界面入口；改不了 `standard`/`ptc`/`cordis` 预设内置的 `/plan` 命令与 `exit_plan_mode` 工具。
3. **交付文件引用**（`deliverable-file-references`）：关闭后停止注入交付文件链接提示词；保留变更文件卡片，改不了 `standard`/`ptc`/`cordis` 预设内置的 `present` 工具。
4. **DSH 开发上下文**（`harness-dev-context`）：关闭后停止向系统提示词和运行时上下文注入 DSH 源码路径与 Web GUI / HMR 说明；仅影响开发 DSH 自身时的自动路径指引。
5. **MCP 资源工具**（`mcp-resources`）：关闭后隐藏 `list_mcp_resources`、`list_mcp_resource_templates`、`read_mcp_resource` 三个工具与对应提示词段；不影响已配置的 MCP Server 与普通 MCP Tools。
6. **内置运行环境路径**（`workspace-dependencies`）：关闭后在 Desktop 环境下隐藏 `load_workspace_dependencies` 工具；非 Desktop 环境下宿主默认未启用该行。

**Why this priority**: 直接通过宿主官方持久化机制修改 profile `cordis.patch.yml`，去掉易失的内存覆写、独立存储域和重启重试逻辑，架构简洁且便于后续在声明式清单中自由增删宿主行；面板把变更范围、局限与被禁用行 id 透明呈现给用户，杜绝误解。

**Independent Test**: 在「官方功能开关」面板逐项开关上述 6 项，核对 profile `cordis.patch.yml` 写入内容、全部官方预设健康无 `broken`、面板中每项的变更说明/受管行状态与汇总的「已禁用的行」列表、重启后自动生效，以及停用本行后 profile 中的禁用项保持不变。

**Acceptance Scenarios**:

1. **Given** 「官方功能开关」面板已打开，**When** 查看面板内容，**Then** 显示全部 6 项官方宿主功能；每一项均包含标题、实际变更内容与改不了的范围说明、对应宿主行 id 及启用/禁用状态；面板同时汇总列出当前全部被禁用的受管行 id。
2. **Given** 用户关闭任一功能项（如 `harnessDevContext`、`mcpResources`、`schedule`、`plan`、`present`），**When** 检查当前 profile 的 `cordis.patch.yml`、预设健康状态与新建会话，**Then** 对应宿主行被持久化写入为 `disabled: true`；启用 HMR 时立即生效，全部官方预设健康无 `broken`，新会话中相应提示词段或工具按说明移除，面板汇总列出这些被禁用的行 id。
3. **Given** 用户重新打开此前关闭的功能项，**When** 检查 profile 的 `cordis.patch.yml` 与面板状态，**Then** 对应宿主行恢复启用（与 bundle 默认一致时冗余覆写被清理），对应行从已禁用列表中消失。
4. **Given** 非 Desktop 环境下 `workspace-dependencies` 默认按 `!!js` 条件停用，**When** 打开面板或切换该项，**Then** 面板准确显示该行当前未启用且避免向 `cordis.patch.yml` 硬写 `disabled: false` 导致启动校验报错。
5. **Given** 某几项功能已关闭，**When** 重启 DSH，**Then** 因配置已写入 profile，重启后无需插件重放即保持禁用状态。
6. **Given** 某几项功能已关闭，**When** 用户停用「官方功能开关」行或卸载本包，**Then** 已写入 profile `cordis.patch.yml` 的禁用配置保持原样。
7. **Given** 用户在外部直接修改 profile `cordis.patch.yml` 停用了某受管宿主行，**When** 打开或刷新「官方功能开关」面板，**Then** 对应功能状态、行状态与已禁用行汇总列表准确反映最新真实状态。

---

### Edge Cases

- 非 Desktop 环境或未配置 `DSH_PRIMARY_RUNTIME` 时，宿主行 `workspace-dependencies` 在 bundle 中默认通过 `!!js` 条件停用：面板识别其条件停用状态，恢复启用时仅清除 profile 覆写而非硬写 `disabled: false`，防止启动报 `ValidationError: $.source missing required value`。
- 宿主行 `goal` 与 Web 默认停用行（`plan-mode`、`tool-todo`、`tool-goal`、`command-goal`）不纳入受管清单，避免破坏官方预设或反向开启已停用宿主行。
- 无 profile 环境（例如不挂载 `pluginManager` 的纯配置运行模式）时，切换接口返回明确不可用错误码并在面板给出可读提示，读取状态仍基于 loader 展示。
- 宿主未开启 HMR 时，写入 `cordis.patch.yml` 成功保存，响应与面板明确提示重启后生效。
- 某受管行被更高优先级层（如 home patch 或命令行 `--patch`）覆写时，切换结果诚实反映实际状态。
- 工具 Schema 精简行仅处理目标工具已存在的字段，目标工具未挂载（例如 Linux 下无 `pwsh`）时安全跳过；第三方插件注册的同名 `bash` 工具同样获得一致的 Schema 裁剪。
- 若某预设自带独立工具执行器（例如 `ptc` 预设挂载 `@deepseek-ai/dsh-tool-executor-ptc`），工具 Schema 精简行自动识别并跳过该会话。
- 停用「精简工具 Schema」行时，运行中会话与新建会话均安全释放注册，不出现 `ToolExecutorUnavailableError`。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `codex-behavior` 预设子行 MUST 将简洁模式行为提示词精简为两段静态英文（简洁行动更新、证据闭环与止损收敛），位于 persona 之后、工具规则之前，不含 `{{...}}` 插值与模型名。
- **FR-002**: 精简后的 `codex-behavior` MUST 包含“证据闭环”硬规则：未经本回合真实命令输出与退出码验证，不得宣称修复生效或测试通过；未验证时须明确说明未验证。
- **FR-003**: `preset-lite` 的 `persona` 配置 MUST 保持 `prefix: ''` 且不启用 `complete: true`，继续保留所选官方模块各自的工具提示词段。
- **FR-004**: `preset-lite` 声明中 `tool-fs` 子行配置 MUST 设置 `readLimit: 300`，并保持 `applyPatch: false` 不变。
- **FR-005**: 本包 MUST 新增一个独立可开关的宿主功能行（如 `slim-tool-schema`，中文标题「精简工具 Schema」，带独立图标与中英文元数据，可在 Plugins 页单独启停），与 `preset-lite` 解耦。
- **FR-006**: 该独立功能行启用时，MUST 对使用原生工具执行（native 模式）的会话始终生效，无论会话权限为 `read-only`、`workspace-write` 还是 `danger-full-access`，不做权限条件判断：从 `bash`、`pwsh`、`edit`、`write` 的模型可见 Schema 中移除 `sandbox_permissions` 与 `justification` 参数字段。
- **FR-007**: 该独立功能行 MUST 精简 `bash` 与 `pwsh` 工具的模型可见顶层 `description`，移除沙箱拒绝/升级与冗长平台说明，保留核心执行规则；MUST 保留 `bash`/`pwsh` 的 `description` 入参字段及其他参数定义与执行逻辑原样不变（去除 `bash` 的 `description` 入参字段不在本次实现范围）。
- **FR-008**: 该独立功能行 MUST 完整透传官方工具执行、并发调度、取消、日志与拦截管线，自动跳过已声明自定义执行器（如 PTC）的会话，并在行停用时干净卸载、恢复官方原始 Schema。
- **FR-009**: 「官方功能开关」（`official-features`）MUST 重构为声明式宿主行配置表驱动，直接修改当前 profile 的 `cordis.patch.yml` 持久化禁用或恢复对应宿主行，彻底移除运行期 `loader.update` 改写 preset、`storageDomain` 关闭记录、内存快照撤销、配置重载重放与启动轮询重施加逻辑。
- **FR-010**: 「官方功能开关」MUST 管理 6 项经实测安全的直接引入 DSH 宿主行功能：`schedule`（`schedule`、`ui-schedule`）、`plan`（`ui-plan`）、`present`（`deliverable-file-references`）、`harnessDevContext`（`harness-dev-context`）、`mcpResources`（`mcp-resources`）、`workspaceDependencies`（`workspace-dependencies`）；MUST 保护含 `!!js` 条件停用的行（如无 `DSH_PRIMARY_RUNTIME` 时的 `workspace-dependencies`）不被误写 `disabled: false`；停用本行或卸载本包后 MUST 保留已写入 profile 的禁用配置。
- **FR-011**: 「官方功能开关」路由返回与前端配置面板 MUST 为每项功能明确展示名称、实际变更内容与改不了的范围说明（例如 `plan` 明确说明改不了预设内置的 `/plan` 与 `exit_plan_mode` 工具、`present` 明确说明改不了预设内置的 `present` 工具）、开关、其受管宿主行 id 及各行启用/禁用状态，并汇总展示当前全部被禁用的受管行 id；中英文字典（`src/client/locales.ts`）与行元数据（`rows/official-features/locale/*.json`）MUST 同步更新。
- **FR-012**: 构建入口、包导出、`package.json`（含清理不再使用的 `@deepseek-ai/dsh-storage-domain`/`zod` 等冗余依赖，若无其他模块依赖）、`cordis.patch.yml`、`rows/` 元数据与图标、`locale/` 元数据、`README.md`、`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md` MUST 与上述变更同步更新。其中 `README.md` MUST 明确记录两条面向用户的说明（用户明确要求，优先于宪章原则 III 的文档归属划分，并在计划 Complexity Tracking 中注明「用户要求」）：
  1. **已知风险提示**：说明启用「精简工具 Schema」行后，无论当前会话权限模式为何（`read-only`、`workspace-write` 或 `danger-full-access`），均始终清理 `sandbox_permissions` 与 `justification` 参数及对应描述，受限模式下模型不会主动发起单次沙箱提权重试；
  2. **预期功能（Planned Feature）**：说明「去除 `bash` 工具的 `description` 入参字段（缺省自动回填）」正在考虑中，作为后续预期功能，本次不实现。
- **FR-013**: 单元测试 MUST 覆盖精简后的 `codex-behavior` 段序与文本、简洁模式 `tool-fs` `readLimit: 300` 声明、独立 Schema 精简行的参数与描述裁剪/PTC 跳过/执行透传/卸载恢复、重构后「官方功能开关」的 profile 写入/条件行保护/行状态汇总/已禁用行展示/变更说明文案/错误态处理、行元数据清单与前端面板展示。
- **FR-014**: 真机端到端验证 MUST 确认简洁模式新会话的系统提示词与 `read` 300 行上限、独立 Schema 精简行的启停效果与 PTC 兼容性、重构后「官方功能开关」写入 `cordis.patch.yml`/4 个官方预设健康无 `broken`/面板展示变更范围与被禁用行/重启保持/停用行不回滚，以及停用精简行后官方标准模式基线回归正常。

### Key Entities

- **`preset-lite`**：简洁模式预设声明，包含精简后的 `codex-behavior` 与 `readLimit: 300` 的 `tool-fs`。
- **`codex-behavior`**：简洁模式行为提示词子行，注册「简洁行动更新」与「证据闭环与止损收敛」两段静态英文。
- **精简工具 Schema 行（`slim-tool-schema`）**：本包新增的第七个独立可开关宿主功能行，负责在 native 会话中始终裁剪 `bash`/`pwsh`/`edit`/`write` 的沙箱参数与 `bash`/`pwsh` 顶层描述，并原样委托执行。
- **官方功能清单（`official-features`）**：声明式宿主行配置表（6 项），记录每项功能的标识与对应直接引入 DSH 的宿主行 id 列表，持久化修改当前 profile 的 `cordis.patch.yml` 并向面板输出每项变更范围、受管行状态与已禁用行汇总。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 简洁模式新会话中 `codex-behavior` 提示词词数较现状（约 220 词）下降 50% 以上，包含证据闭环与止损收敛规则，且同一会话连续多轮系统提示词前缀 100% 静态一致。
- **SC-002**: 简洁模式新会话对超过 300 行的文件执行默认 `read` 时，单次返回恰为 300 行并附分页提示。
- **SC-003**: 启用「精简工具 Schema」行后，native 会话（简洁模式与标准模式）的 `bash`、`pwsh`、`edit`、`write` 工具 Schema 中 0 处出现 `sandbox_permissions` 或 `justification`，`bash`/`pwsh` 顶层描述显著缩短且常规命令/文件工具执行 100% 正常；PTC 会话不受影响；停用该行后恢复官方原始 Schema。
- **SC-004**: 「官方功能开关」面板展示全部 6 项开关、每项变更内容与局限说明、受管宿主行状态及当前已禁用行汇总；关闭全部 6 项后，对应条目持久化写入 profile `cordis.patch.yml`，4 个官方预设全部健康无 `broken`，新会话相应工具与系统提示词段移除；重启与停用本行后禁用配置保持生效。
- **SC-005**: `README.md` 明确包含两条用户要求说明（始终清理沙箱参数的已知风险提示、去除 `bash` 的 `description` 入参字段的预期功能说明），且 `pnpm format && pnpm check && pnpm build` 与真机端到端验收全部通过。

## Assumptions

- 本包目标对齐宿主版本 `@deepseek-ai/dsh` `0.2.2-rc.5`。
- `bash` 执行器由用户自行配置（如 `dsh-bash-native`），「精简工具 Schema」行只基于模型可见工具名（`bash`/`pwsh`/`edit`/`write`）裁剪 Schema，不耦合特定 shell 执行器实现。
- `create_worktree` 由用户在外部停用，不纳入本包管理范围。
- 「官方功能开关」直接修改当前 profile 的 `cordis.patch.yml`，不再读写旧存储域文件。
- 预设与工具 Schema 改动仅影响改动后新建的会话，不追溯改写既有历史会话。
- 「精简工具 Schema」行默认随本包启用（与其他功能行一致），用户可随时在 Plugins 页单独关闭该行以恢复官方完整 Schema。
