# Changelog

## Unreleased

- 实机测试 `gui-up.sh` 在期望端口被占用时保持占用进程运行，改为由系统分配空闲端口并从启动日志导出实际端口为 `RDT_GUI_PORT`；新增 `tests/gui-up.test.ts`，同步 `real-device-test` skill 的端口说明。
- 文件能力增强：编辑态选中文本时在顶部语言标签右侧展示字数与起止行列。
- 修复 DSH 桌面端代码编辑态按 `Ctrl/Cmd+/`、`Ctrl/Cmd+?`、`Ctrl/Cmd+Shift+/` 被宿主「快捷键」速查抢占的问题：焦点位于插件编辑器正文时由编辑器接管并切换注释，只读与无注释语法文件静默消费，焦点移出编辑器后宿主快捷键行为保持不变。
