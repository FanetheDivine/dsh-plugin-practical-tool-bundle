# Changelog

## Unreleased

- 新增可开关功能行「pwsh 替换为 bash」（`bash-instead-of-pwsh`）：Windows 上把会话可见的 `pwsh` 换成随包引擎执行的 `bash`，不区分预设；工具描述使用精简文案，引擎不可用时保持 `pwsh` 并记录 warning。
- 简洁模式（`preset-lite`）删除自带的引擎探测与 shell 组组合，声明与标准模式一致，Windows 的 shell 由替换行统一提供。
- 移除 `./lite-bash-executor` 导出；新增 `./bash-instead-of-pwsh` 导出与行元数据。
