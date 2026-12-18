# Changelog

## [2.0.20] - 2026-12-18

## Unreleased

- 实机测试 `gui-up.sh` 在期望端口被占用时保持占用进程运行，改为由系统分配空闲端口并从启动日志导出实际端口为 `RDT_GUI_PORT`；新增 `tests/gui-up.test.ts`，同步 `real-device-test` skill 的端口说明。
- 文件能力增强：编辑态选中文本时在顶部语言标签右侧展示字数与起止行列。
- 修复 DSH 桌面端代码编辑态按 `Ctrl/Cmd+/`、`Ctrl/Cmd+?`、`Ctrl/Cmd+Shift+/` 被宿主「快捷键」速查抢占的问题：焦点位于插件编辑器正文时由编辑器接管并切换注释，只读与无注释语法文件静默消费，焦点移出编辑器后宿主快捷键行为保持不变。
- 合并且只保留「优化Agent工具」功能行，由配置面板的三个开关控制精简工具 Schema、后台任务等待规范与 pwsh 替换为 bash，并保留可选自定义 Git Bash 路径。
- 三个工具能力共用 `tools/change` 协调器，外部事件按微任务合批并屏蔽影子写入同步发出的事件，消除批量注册工具时的跨能力事件风暴。
- README 合并原三节为「优化Agent工具」无序列表，并同步更新工作机制、已知风险与开发文档。
- 优化Agent工具配置改为宿主 volatile 字段并通过 `loader/volatile-update` 热切换能力，新增认证探针路由与受环境变量门控的真实工具写入压力动作，补充真实 DSH 宿主端到端验证脚本。
- 修复 Windows 完全权限会话切换后 prompt 工具列表同时出现 `pwsh` 与 `bash` 的问题：切换时先隐藏 `pwsh` 再挂载 Git Bash `bash`，切回受限模式恢复 `pwsh`。
