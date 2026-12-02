# Changelog

## Unreleased

### Added

- 新行 `job-background-wait`「后台任务等待规范」：在 `system-prompt/assemble` 瀑布上把宿主的 `tool:jobs` 段替换为一条统一规则，对所有预设生效
- 规则要求下一步依赖慢命令时用 `run_in_background` 启动并结束回合，等完成通知后再用 `job_output` 读取结果，不用 `sleep` 轮询
- 注入按会话可见的 job 工具决定；`minimal` 等声明完整提示词的预设保持原样
- 停用本行即恢复宿主官方提示原文，后台任务工具契约不变