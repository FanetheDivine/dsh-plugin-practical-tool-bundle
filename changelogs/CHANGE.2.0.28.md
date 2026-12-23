# Changelog

## [2.0.28] - 2026-12-23

## Unreleased

- 右侧栏 Shell 卡片复制后保留选区，粘贴与撤销/重做支持连按。
- **侧栏能力增强 / Agent优化**: Windows 下拉起侧栏终端（包装 `ctx.subprocess.spawnTerminal`）与 `GitBashExecutor` 执行 Agent `bash` 命令时自动补充 `LANG=C.UTF-8`（按大小写无关保留已有非 `C`/`POSIX` 区域配置及显式 `undefined` 墓碑），修复未配置 `~/.bashrc` 时 Git Bash 粘贴中文乱码、退格错位及中文路径八进制转义问题。
