# Changelog

## [2.0.9] - 2026-12-07

## Unreleased

- 重绘插件根包、全部功能行（含简洁模式预设）及侧栏清理按钮的 SVG 图标，统一为 36×36 视觉风格。
- 精简 README、包描述、预设描述、中英文元数据及前端界面文案，移除所有破折号与括号式解释。
- 补齐 `lite-preset` 行的元数据、图标导出与用户可见文案自动化校验测试。
- 新增独立行 `compaction-config`（「配置压缩参数」），实例化官方 `@deepseek-ai/dsh-compaction-basic`（默认 `thresholdRatio: 0.4`、`retainRatio: 0.05`），并在 Plugins 页提供可编辑、可持久化热重载生效的参数配置面板。
