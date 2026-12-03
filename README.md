# DSH实用工具组合包

[![npm version](https://img.shields.io/npm/v/dsh-plugin-practical-tool-bundle)](https://www.npmjs.com/package/dsh-plugin-practical-tool-bundle)
[![npm downloads](https://img.shields.io/npm/dm/dsh-plugin-practical-tool-bundle)](https://www.npmjs.com/package/dsh-plugin-practical-tool-bundle)
[![license](https://img.shields.io/npm/l/dsh-plugin-practical-tool-bundle)](https://github.com/FanetheDivine/dsh-plugin-practical-tool-bundle/blob/main/License)

一组可在 Plugins 页逐项开关的 DSH 实用小工具，附带「简洁模式」预设。

## pwsh 替换为 bash

Windows 下在 `danger-full-access` 权限会话中把 `pwsh` 替换为 `bash`，直接使用电脑已安装的 Git Bash 执行命令。

- 自动查找本机 Git for Windows；也可通过插件配置 `bashPath` 或环境变量 `DSH_GIT_BASH_PATH` 指定路径。
- 工具说明会告知模型当前是 Git Bash，以及无独立 argv 传参、MSYS 路径转换等注意点。
- 命令失败或超时时，返回信息会提醒模型排查 Git Bash 路径或参数解析问题。
- **局限**：仅在 Windows 的 `danger-full-access` 模式生效；`read-only` / `workspace-write` 受限模式或本机未安装 Git Bash 时保留 `pwsh`。切换会话权限模式时自动生效或恢复。

## 精简工具 Schema

在原生工具会话中移除 `bash`、`pwsh`、`edit`、`write` 的 `sandbox_permissions` 与 `justification` 参数，保留各工具原有描述。

- **局限**：启用后会无条件移除提权参数，受限模式下模型不会主动发起单次提权重试；PTC 等自定义执行器预设自动跳过。

## 后台任务等待规范

将后台任务提示改为统一等待规则：慢命令用 `run_in_background` 启动后直接结束回合，等完成通知再读结果，避免轮询空等。

- **局限**：完全自定义完整提示词的预设（如 `minimal`）不受影响。

## 一键清理会话

点击侧栏底部的扫帚图标，批量归档未置顶会话并永久删除已归档会话。

- 自动跳过运行中和当前打开的会话。
- **局限**：已归档会话删除后无法恢复；仅识别当前窗口打开的会话。

## 推理报错自动重试

模型服务拒绝历史推理块报错时，自动去掉模型上下文中的历史推理内容并重试一次。

- 页面显示的对话记录保持不变。
- **局限**：仅针对历史推理块签名/解密类错误，每步最多重试一次。

## 加载项目 Claude 技能

自动读取当前项目 `.claude/skills` 目录下的技能供会话使用。

- **局限**：只读不写，需要项目目录含 `.git` 作为项目根。

## 重启按钮

在侧栏底部添加一键重启按钮。网页版重启服务并自动刷新，桌面版重启应用。

- **局限**：重启会中断正在进行的对话。

## 手机大按钮

在小屏设备（宽度 ≤ 767px）放大侧栏、会话列表、顶栏和输入框的点击区域与字号。

## 官方功能开关

在配置页逐项关闭或恢复六项官方宿主功能：自动化任务、计划界面、交付文件引用、DSH 开发上下文、MCP 资源工具、内置运行环境路径。

- **局限**：配置直接写入当前 profile，停用或卸载本插件后已写入的开关保持原样；部分预设内置的 `/plan`、`present` 工具随预设保留。

## 简洁模式预设

新建会话可选「简洁模式」：精简为 16 个日常编程工具，`read` 单次上限 300 行，附带简洁行动更新与验证闭环提示。

- **局限**：改动仅影响新建会话，官方标准模式保持原样。
