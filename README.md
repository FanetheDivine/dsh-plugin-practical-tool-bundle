# DSH实用工具组合包

[![npm version](https://img.shields.io/npm/v/dsh-plugin-practical-tool-bundle)](https://www.npmjs.com/package/dsh-plugin-practical-tool-bundle)
[![npm downloads](https://img.shields.io/npm/dm/dsh-plugin-practical-tool-bundle)](https://www.npmjs.com/package/dsh-plugin-practical-tool-bundle)
[![license](https://img.shields.io/npm/l/dsh-plugin-practical-tool-bundle)](https://github.com/FanetheDivine/dsh-plugin-practical-tool-bundle/blob/main/License)

这些工具都可以在 Plugins 页单独开关；另附简洁模式预设。

## 一键清理会话

点侧栏底部的扫帚，再点「清理」并确认。

- 未置顶的会话会被归档，包括未分组的会话。
- 已归档的会话会被永久删除，删除后无法恢复。
- 运行中和打开着的会话会跳过。

## 推理报错自动重试

模型服务因历史推理内容报错时，自动去掉历史推理内容并重试一次。

- 你看到的对话记录保持原样。

## 加载项目 Claude 技能

会话自动加载项目里 `.claude/skills` 下的技能。

- 项目根是会话目录向上第一个含 `.git` 的目录。
- 只读取，不修改文件。

## 重启按钮

点侧栏底部的重启按钮并确认。

- 网页版重启服务，页面在服务恢复后自动刷新。
- 桌面版关闭应用并自动重新打开。
- 进行中的对话会中断。

## 手机大按钮

在手机上放大侧栏、会话列表、顶栏和输入框的按钮与文字。

- 屏幕宽度不超过 767px 时生效。

## 官方功能开关

在 Plugins 页打开本插件的「官方功能开关」行，进入配置页，直接修改当前 profile 的 `cordis.patch.yml` 逐项开关六项直接引入 DSH 的官方宿主功能，并查看当前全部被禁用的宿主行：

| 功能 | 对应宿主行 | 关闭后实际变更 | 范围说明 |
| --- | --- | --- | --- |
| 自动化任务 | `schedule`、`ui-schedule` | 定时任务服务与任务页面停用；各预设中的 4 个 `schedule_*` 工具随服务下线一并失效 | 已有定时任务数据保留 |
| 计划界面 | `ui-plan` | 隐藏输入框的计划模式界面入口 | 改不了 `standard`、`ptc`、`cordis` 预设内置的 `/plan` 命令与 `exit_plan_mode` 工具 |
| 交付文件引用 | `deliverable-file-references` | 停止向系统提示词注入交付文件链接引用说明 | 保留变更文件卡片；改不了 `standard`、`ptc`、`cordis` 预设内置的 `present` 工具 |
| DSH 开发上下文 | `harness-dev-context` | 停止注入 DSH 源码路径及 Web GUI / HMR 说明 | 仅关闭扩展 DSH 自身源码时的自动上下文提示 |
| MCP 资源工具 | `mcp-resources` | 隐藏 `list_mcp_resources`、`list_mcp_resource_templates`、`read_mcp_resource` 及对应提示词段 | 不影响已配置的 MCP Server 管理与普通 MCP Tools |
| 内置运行环境路径 | `workspace-dependencies` | Desktop 环境下隐藏 `load_workspace_dependencies` 工具 | 非 Desktop 环境默认未启用 |

- 配置直接写入当前 profile 的 `cordis.patch.yml`，重启后持续生效。
- 停用本插件行或卸载本包后，已写入 profile 的禁用配置保留。

## 精简工具 Schema

在原生工具执行（native）会话中裁剪 `bash`、`pwsh`、`edit`、`write` 的模型可见 Schema，可在 Plugins 页单独开关：

- 移除 `bash`、`pwsh`、`edit`、`write` 中的 `sandbox_permissions` 与 `justification` 参数。
- 精简 `bash` 与 `pwsh` 顶层描述，保留核心执行规则并去除沙箱拒绝与 Windows 受限令牌说明。
- 保留 `bash`、`pwsh` 的 `description` 入参字段与官方工具执行管线；PTC 等自定义执行器预设自动跳过。
- **已知风险**：启用本行后，无论当前会话选择的权限模式为何（`read-only`、`workspace-write`、`danger-full-access` 等），都会始终从 Schema 与描述中清理 `sandbox_permissions` 和 `justification`，不做权限条件判断；在受限沙箱模式下模型不会主动发起单次沙箱提权重试。如需恢复提权参数，在 Plugins 页停用本行即可。
- **预期功能（Planned Feature）**：去除 `bash` 工具的 `description` 入参字段（调用前自动按命令补齐）正在评估中，计划作为后续可选能力提供。


## 后台任务等待规范

在任意预设的会话里，把宿主自带的后台任务提示段替换成一条统一规则，可在 Plugins 页单独开关：

- 下一步依赖慢命令的结果时，用 `run_in_background` 启动它并结束回合。
- 等后台任务的完成通知，再用 `job_output` 读取结果。
- 等待期间不做 `sleep` 轮询，也不反复空读 `job_output`、`job_list`。
- 与该结果无关的读、搜索与编辑照常进行。
- 对所有预设生效，包括自建预设与挂自定义执行器的预设。
- 后台任务工具的启动、读取、取消与结果契约保持官方原样。
- 停用本行恢复宿主官方提示原文。

## pwsh 替换为 bash

Windows 上把会话里的 `pwsh` 工具换成 `bash`，不区分预设，可在 Plugins 页单独开关。

- 命令由随包安装的 dsh-bash-native 0.3.8 rubash 引擎执行，不依赖系统 PowerShell、Git for Windows、MSYS2、Cygwin 或 WSL。
- 工具描述写明命令由 Git Bash 执行，并给出 `workdir` 用原生路径、命令内用 POSIX 路径与含空格路径加引号的注意事项；系统提示词不插入 shell 说明段。
- 引擎缺失或校验失败时保持 `pwsh`，并在日志记录一条 warning；会话照常可用。
- 依赖随本包安装，约 51 MB；修复引擎后重启 DSH 才会换成 `bash`。
- 停用本行后，已打开的会话在下一步回到 `pwsh`。

## 简洁模式预设

新建会话可以选择「简洁模式」。它用 16 个工具覆盖日常写代码，并附带两段精简英文行为提示词。

- 命令工具按平台声明：Windows 声明 `pwsh`、其它平台声明 `bash`；Windows 上的 `pwsh` 由上一条替换行换成 `bash`。
- 工具面、`read` 300 行上限与两段行为提示词不随替换变化。
- 工具包含读、写、编辑、搜索、命令、后台任务、技能、网络、提问、子代理与 `send_message`。
- `read` 工具默认与单次读取上限为 300 行。
- 提示词包含简洁行动更新、证据闭环与止损收敛两段英文，位于工具规则之前。
- 身份句不含模型名，切换模型不改变系统提示词。
- 官方标准模式保持原样；简洁模式以保留模块的官方提示词段为基础。
