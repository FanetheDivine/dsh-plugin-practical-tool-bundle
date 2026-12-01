# Changelog

## [2.0.4] - 2026-12-01

## Unreleased

- 简洁模式预设（`preset-lite`）：Windows 上改用 dsh-bash-native 0.3.8 的 rubash bash，替换 `pwsh`；引擎校验失败时保留 `pwsh` 并记录 warning。
- 新增运行时依赖 `dsh-bash-native@0.3.8`、`./lite-preset` 与 `./lite-bash-executor` 导出；非 Windows 与其他预设保持原样。
