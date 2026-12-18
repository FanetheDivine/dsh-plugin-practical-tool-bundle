# DSH 实用工具组合包

[![npm version](https://img.shields.io/npm/v/dsh-plugin-practical-tool-bundle)](https://www.npmjs.com/package/dsh-plugin-practical-tool-bundle)

让 DSH 变得更好用

## 文件能力增强

- 默认显示隐藏文件与隐藏目录。
- 支持将文件、文件夹和选中的文本快捷添加到对话。
- 支持各类文件系统操作，如编辑、新建、删除、切换路径等。
- 编辑态选中文本时，在顶部语言标签右侧显示字数和起止行列。
- 具有 vscode 风格的各类编辑器功能，例如语法高亮、切换注释等。

## 官方插件配置

可视化地配置和关闭官方插件。

## 简洁模式

精简工具与提示词的轻量对话预设。

## 性能优化

优化 DSH 性能。

## 加载项目 Claude 技能

自动读取项目 `.claude/skills` 目录中的技能。

## 重启按钮

在侧栏底部添加一键重启按钮。

## 一键清理会话

在侧栏底部批量归档未置顶会话并删除已归档会话。

## 推理报错自动重试

历史推理块导致模型报错时自动去除并重试。

## 手机大按钮

在小屏设备放大常用控件的点击区域和字号。

## 优化Agent工具

- 精简工具 Schema：移除 `bash`、`pwsh`、`edit`、`write` 的权限申请参数。
- 后台任务等待规范：让慢命令与定时延后在后台运行并等待完成通知，移除 `job_output` 的阻塞等待参数。
- pwsh 替换为 bash：Windows 下在 `danger-full-access` 模式用本机 Git Bash 替代 `pwsh`。
- 工作区目录切换工具：提供 `change_workdir` 切换到工作区子目录或复位回工作区根目录，并移除 `bash` 与 `pwsh` 的 `workdir` 参数。
