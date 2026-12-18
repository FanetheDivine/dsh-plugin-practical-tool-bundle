# Changelog

## [2.0.17] - 2026-12-18

## Unreleased

- 新增「性能优化」功能行（默认启用，位于「简洁模式」之后），关闭右侧边栏宽度过渡动画以减少布局重排。
- 调整功能行顺序，将「加载项目 Claude 技能」与「重启按钮」移至「一键清理会话」之上。
- 右侧文件树悬停 `@` 引用改为纯 CSS 伪元素挂载于行尾 `.accessory`，移除 DOM 注入与观察器。
- 隐藏项默认开启改由宿主 `setSearchPreferences` 直接同步，移除 `hidden-files` 的 `MutationObserver`、隐藏目录透明度变更、模拟三连点与 DOM 兜底同步；仅 `editable-document` 保留收敛至右侧栏的监听。
- 前端状态轮询间隔调整为 10 秒；项目 Claude 技能扫描改为有界并发读取。
