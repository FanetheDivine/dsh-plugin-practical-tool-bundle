# Changelog

## Unreleased

### Changed

- 将全部 `@deepseek-ai/dsh-*` 依赖与传递核心包对齐升级至 `@deepseek-ai/dsh@0.3.0-rc.5`；「Agent优化」的「精简工具 Schema」（`slimToolSchema`）扩展移除 `bash` 与 `pwsh` 的 `description` 参数及顶层描述引导句，并在回调入口剥离空白或非字符串 `description`，与 `changeWorkdir` 及 `bashInsteadOfPwsh` 共享可逆原地补丁安全协同
- `pnpm build` 与 `pnpm dev` 为 `tsdown` 传入 `--logLevel warn`，抑制正常构建与热重建的 info 级冗余输出，保留警告与错误
- 新增 `.dsh/skills/release/scripts/wait-npm-version.sh` 轮询 npm 上的包版本直到与 `package.json` 一致；`wait-ci-run.sh` 移入 `.dsh/skills/release/scripts/`，`release` skill 通过相对路径 `./scripts/` 调用两个脚本，并同步移除 `docs/development.md` 中的旧路径说明
