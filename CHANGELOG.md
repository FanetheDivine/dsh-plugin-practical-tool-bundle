# Changelog

## Unreleased

### Changed

- `pnpm build` 与 `pnpm dev` 为 `tsdown` 传入 `--logLevel warn`，抑制正常构建与热重建的 info 级冗余输出，保留警告与错误
- 新增 `.dsh/skills/release/scripts/wait-npm-version.sh` 轮询 npm 上的包版本直到与 `package.json` 一致；`wait-ci-run.sh` 移入 `.dsh/skills/release/scripts/`，`release` skill 通过相对路径 `./scripts/` 调用两个脚本，并同步移除 `docs/development.md` 中的旧路径说明
