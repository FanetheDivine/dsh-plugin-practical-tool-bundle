# Changelog

## [2.0.36] - 2026-12-25

## Unreleased

### Added

- 体验优化新增「非正常结束 Turn 允许 Fork」开关（`extendTurnFork`，默认开启）：解锁对话中全部已渲染但被禁用的 Turn 尾部 Fork 按钮，沿用 DSH 原有位置且兼容冷读崩溃中断 Turn 的已落盘截断边界，关闭时即时恢复原生状态

### Changed

- 功能行图标：等比放大「简洁模式」四色四角星至 33×33；将「Agent 优化」图标更新为暖橙精密齿轮搭配紫蓝 AI 四角星芒；将「体验优化」图标更新为蓝靛圆角底板三轨精密调节滑块
- 功能行合并与重排：将「侧栏能力增强」「性能优化」「Claude Skill」「推理报错自动重试」合并为「体验优化」（`experience-optimization`，含 5 个独立热更新开关，拆分「Shell 保持连接」与「禁止过渡动画」）；将「重启按钮」「清理会话」合并为「小工具」（`widgets`，含 2 个独立热更新开关）；行顺序调整为「简洁模式 → Agent 优化 → 体验优化 → 小工具 → 官方插件配置」
- 后台任务等待规范：调整 `## Background jobs` 提示词顺序，合并慢命令与 shell 条件后台等待，并提示为后台命令设置停止条件或用后台 `sleep` 唤起检查
- 功能行元数据：精简 `agent-optimization`、`official-features`、`perf-optimization`、`sidebar-file-tools`、`sweeper` 等功能行的中英文描述并对齐 `Agent 优化`、`Claude Skill` 与 `清理会话` 标题
- 简洁模式图标：调整 `rows/lite-preset/icon.svg` 为无底板居中舒展四色四角星，采用纯渐变填充并均衡蓝、红、绿、金黄四色占比
