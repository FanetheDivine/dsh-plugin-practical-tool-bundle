# Research: 同步模板发布轮询与静默构建配置

## External References

| Source | Public URL | Cached Path |
| --- | --- | --- |
| dsh-plugin-template PR #37 (`e139547`) | https://github.com/FanetheDivine/dsh-plugin-template/commit/e139547efb23ec1e0b23e627c587b6a9492e9d06 | N/A |
| dsh-plugin-template PR #38 (`f6e419f`) | https://github.com/FanetheDivine/dsh-plugin-template/commit/f6e419f265b0712a38b973215f207518f33d41fc | N/A |

## Repository Findings

- `.specify/scripts/wait-ci-run.sh` 内容与模板 `.dsh/skills/release/scripts/wait-ci-run.sh` 完全一致，当前尚未迁入 `.dsh/skills/release/scripts/`。
- `.dsh/skills/release/SKILL.md` 当前通过 `.specify/scripts/wait-ci-run.sh <run-id>` 轮询 CI，并通过 `npm view dsh-plugin-practical-tool-bundle version` 单次查询 npm 版本。
- `docs/development.md` 在「维护 worktree 与轮询脚本」节仍列出 `wait-ci-run.sh`，需要在脚本迁出 `.specify/scripts/` 后移除该条目。
- 仓库其余引用检查（含 `.dsh/`、`.specify/`、`.github/`）确认仅 `.dsh/skills/release/SKILL.md` 与 `docs/development.md` 引用 `wait-ci-run.sh`（历史归档 `changelogs/CHANGE.2.0.24.md` 与既有 `specs/084-tests-scripts-constitution/` 保留不变）。
- `package.json` 的 `dev` 为 `tsdown --watch`，`build` 为 `tsdown && tsc -p tsconfig.build.json && pnpm run test:dist --reporter=minimal --silent=passed-only`，尚未为 `tsdown` 传入 `--logLevel warn`。
- 当前仓库 `tsdown.config.ts` 包含 13 个宿主入口与 23 个浏览器产物（`client.js` 及 22 个按需分包），与模板单入口相比构建组更多，`--logLevel warn` 可显著减少正常构建时的 info 级日志噪音。
- `.dsh/skills/real-device-test/` 在本仓库包含多行实机用例与定制脚本，属于组合包特有资产，不在本次同步范围内。
- `CHANGELOG.md` 当前为空模板，需在 `## Unreleased` 下补充本次同步变更记录。
