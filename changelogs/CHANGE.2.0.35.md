# Changelog

## [2.0.35] - 2026-12-25

## Unreleased

### Changed

- 后台任务等待规范：按单次唤醒原则调整 `## Background jobs` 提示词，固定延迟运行一次全时长后台 `sleep`，可通过 shell 检查的条件等待合并为单个后台命令等到条件满足或到达终态再退出，仅在检查需要非 shell 工具时采用间隔较长的后台 `sleep` 回合
- 同步模板 `v0.0.5` 实机测试脚本简化与统一：`setup-env.sh`、`gui-up.sh`、`gui-down.sh` 统一使用 `#!/usr/bin/env bash` 并支持 `--help`；`setup-env.sh` 默认取当前目录并支持 `--profile`；`gui-up.sh` 与 `gui-down.sh` 默认取 `RDT_PROFILE`；`gui-down.sh` 新增 `--clean` 校验隔离不变量后删除 `RDT_RUN_ROOT`；同步更新 `SKILL.md`、`pitfalls.md` 与 `browser-test.mjs` 提示并保留组合包定制
- 合并 `.specify/scripts/wait-pr-merge.sh`、`wait-pr-checks.sh` 与 `.dsh/skills/release/scripts/wait-ci-run.sh` 每轮循环为单次 Node 解析
- 补齐 `.specify/scripts/sync-baseline.sh`、`wait-pr-checks.sh`、`wait-pr-merge.sh` 与 `.dsh/skills/real-device-test/scripts/gui-down.sh` 的 Git `100755` 可执行位，并移除文档与脚本中的冗余 `bash` 调用前缀

### Fixed

- `.specify/scripts/finish-worktree.sh` 校验目标为已注册关联 worktree、启用 `core.longpaths=true` 并保留错误输出、为回退 `node:fs` `rmSync` 增加重试，并将 `--merged` 调整为先本地清理后删远程分支（远程失败记录 `WARNINGS` 并退出 `5`）
- `.specify/scripts/create-worktree.sh` 在推送远程占号前检查目标 `worktrees/<NNN>-<slug>` 目录是否存在，避免本地冲突产生远程孤儿占号分支
- `.specify/scripts/wait-pr-merge.sh` 基线记录初始 `reviewDecision` 避免已有 `CHANGES_REQUESTED` 时误触发，并过滤 `[bot]` 与 `is_bot` 评论同时保留人工评论触发 `FEEDBACK`
