# Changelog

## [2.0.6] - 2026-12-03

- `bash-instead-of-pwsh` 切换为用户本机 Git Bash 执行层，彻底移除 `dsh-bash-native`（rubash）依赖。
- `bash-instead-of-pwsh` 仅在 `danger-full-access` 会话替换 `pwsh`，受限模式保留 `pwsh`，支持运行中切换权限模式动态同步。
- 更新 `bash` 工具说明明确 Git Bash 无独立 argv 传参与 MSYS 路径解析/转换注意点，并在命令报错或超时时附带提醒模型注意 Git Bash 问题的提示句。
- `slim-tool-schema` 移除覆写 `bash`/`pwsh` 顶层描述的行为，仅保留移除 `sandbox_permissions` 与 `justification` 参数。
- 重写并精简 `README.md` 与插件/行元数据文案，聚焦用户视角的功能与局限。
