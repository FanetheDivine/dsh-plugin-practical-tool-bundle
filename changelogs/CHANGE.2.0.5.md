# Changelog

## [2.0.5] - 2026-12-03

### Added

- 新行 `job-background-wait`「后台任务等待规范」：在 `system-prompt/assemble` 瀑布上把宿主的 `tool:jobs` 段替换为一条统一规则，对所有预设生效
- 规则要求下一步依赖慢命令时用 `run_in_background` 启动并结束回合，等完成通知后再用 `job_output` 读取结果，不用 `sleep` 轮询
- 注入按会话可见的 job 工具决定；`minimal` 等声明完整提示词的预设保持原样
- 停用本行即恢复宿主官方提示原文，后台任务工具契约不变
- 新增可开关功能行「pwsh 替换为 bash」（`bash-instead-of-pwsh`）：Windows 上把会话可见的 `pwsh` 换成 Git Bash 执行的 `bash`，不区分预设；工具描述写明 Git Bash 与 Windows 路径注意事项，系统提示词不注入 shell 环境说明段；引擎不可用时保持 `pwsh` 并记录 warning。
- 简洁模式（`preset-lite`）删除自带的引擎探测与 shell 组组合，声明与标准模式一致，Windows 的 shell 由替换行统一提供。
- 移除 `./lite-bash-executor` 导出；新增 `./bash-instead-of-pwsh` 导出与行元数据。
