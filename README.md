# DSH实用工具组合包

[![npm version](https://img.shields.io/npm/v/dsh-plugin-practical-tool-bundle)](https://www.npmjs.com/package/dsh-plugin-practical-tool-bundle)

一组可在 Plugins 页逐项开关的 DSH 实用小工具。

## 简洁模式

新建会话可选「简洁模式」，在标准模式基础上优化提示词，精简工具。

## pwsh 替换为 bash

Windows 下在 `danger-full-access` 权限会话中把 `pwsh` 替换为 `bash`，直接使用电脑已安装的 Git Bash 执行命令。

- **说明**：仅在 Windows 的 `danger-full-access` 模式生效，需要本机安装 Git Bash。切换会话权限模式时自动生效或恢复。

## 精简工具 Schema

在原生工具会话中移除 `bash`、`pwsh`、`edit`、`write` 的 `sandbox_permissions` 与 `justification` 参数，保留各工具原有描述。

- **说明**：开启后模型将无法修改权限，建议开启 `danger-full-access` 模式。

## 后台任务等待规范

注入系统提示词，将后台任务提示改为统一等待规则：慢命令用 `run_in_background` 启动后直接结束回合，等完成通知再读结果，避免轮询空等。

## 一键清理会话

点击侧栏底部的扫帚图标，批量归档未置顶会话并永久删除已归档会话。自动跳过运行中和当前打开的会话。
## 推理报错自动重试

gpt&claude因为推理块报错时，自动去掉模型上下文中的历史推理内容并重试一次。

## 加载项目 Claude 技能

自动读取当前项目 `.claude/skills` 目录下的技能供会话使用。

## 重启按钮

在侧栏底部添加一键重启按钮。

## 手机大按钮

在小屏设备放大侧栏、会话列表、顶栏和输入框的点击区域与字号。

## 官方功能开关

在配置页逐项关闭或恢复六项官方宿主功能：自动化任务、计划界面、交付文件引用、DSH 开发上下文、MCP 资源工具、内置运行环境路径。

## 配置压缩参数

新增独立行 `compaction-config`，直接实例化官方 `@deepseek-ai/dsh-compaction-basic` 引擎，默认触发阈值 `thresholdRatio = 0.4`、尾部保留比例 `retainRatio = 0.05`，可在 Plugins 页该行的配置页中调整并热重载生效。
