# DSH 实用工具组合包

[![npm version](https://img.shields.io/npm/v/dsh-plugin-practical-tool-bundle)](https://www.npmjs.com/package/dsh-plugin-practical-tool-bundle)

一组可在 Plugins 页逐项开关的 DSH 实用工具。

## 简洁模式

精简工具与提示词的轻量对话预设。

## pwsh 替换为 bash

Windows 下在 `danger-full-access` 模式用本机 Git Bash 替代 `pwsh`。

## 精简工具 Schema

移除 `bash`、`pwsh`、`edit`、`write` 的权限申请参数。

## 后台任务等待规范

让慢命令在后台运行并等待完成通知，避免轮询空等。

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

## 官方功能开关

在配置页逐项关闭或恢复六项官方宿主功能。

## 配置压缩参数

新增独立行 `compaction-config`，使用官方 `@deepseek-ai/dsh-compaction-basic` 引擎，默认触发阈值 `thresholdRatio = 0.4`、尾部保留比例 `retainRatio = 0.05`，可在 Plugins 页该行的配置页中调整并热重载生效。
