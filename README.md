# DSH 实用工具组合包

[![npm version](https://img.shields.io/npm/v/dsh-plugin-practical-tool-bundle)](https://www.npmjs.com/package/dsh-plugin-practical-tool-bundle)

让 DSH 变得更好用

## 文件能力增强

- 默认显示隐藏文件与半透明隐藏目录。
- 支持右侧文本文件直接编辑与保存。
- 支持编辑态用快捷键切换注释。
- 允许设置右侧文本预览与编辑字号。
- 悬停文件或文件夹可按光标位置添加到对话。
- 选中已保存文件的代码或 Markdown 渲染文本可弹出「引用文本」浮窗，点击后添加到对话；点击引用可打开对应文件、切换代码模式并选中原文本。

## 官方插件配置

在配置页依次管理上下文压缩阈值、Worktree 工作树目录以及六项官方宿主功能开关。

## 简洁模式

精简工具与提示词的轻量对话预设。

## 一键清理会话

在侧栏底部批量归档未置顶会话并删除已归档会话。

## 推理报错自动重试

历史推理块导致模型报错时自动去除并重试。

## 加载项目 Claude 技能

自动读取项目 `.claude/skills` 目录中的技能。

## 重启按钮

在侧栏底部添加一键重启按钮。

## 手机大按钮

在小屏设备放大常用控件的点击区域和字号。

## 精简工具 Schema

移除 `bash`、`pwsh`、`edit`、`write` 的权限申请参数。

## 后台任务等待规范

让慢命令与定时延后在后台运行并等待完成通知，移除 `job_output` 的阻塞等待参数。

## pwsh 替换为 bash

Windows 下在 `danger-full-access` 模式用本机 Git Bash 替代 `pwsh`。
