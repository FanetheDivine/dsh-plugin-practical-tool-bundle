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

## Technical Decisions

### Decision 1: 迁入 release skill 脚本并处理仓库差异

- **Decision**: 将 `.specify/scripts/wait-ci-run.sh` 移动到 `.dsh/skills/release/scripts/wait-ci-run.sh`，从模板复制 `.dsh/skills/release/scripts/wait-npm-version.sh` 并设为可执行；同步更新 `.dsh/skills/release/SKILL.md`，从 `docs/development.md` 仅移除 `wait-ci-run.sh` 条目。
- **Rationale**: `wait-ci-run.sh` 与模板版本字节一致，可直接迁移；`wait-npm-version.sh` 动态读取根目录 `package.json` 的 `name` 与 `version`，可自动适配 `dsh-plugin-practical-tool-bundle`，替换原 `SKILL.md` 中硬编码包名的单次 `npm view` 命令。`docs/development.md` 其余差异属于本仓库多行架构、测试清单与文件地图，保留现状仅移除迁出条目。
- **Alternatives considered**: 保留 `.specify/scripts/wait-ci-run.sh` 副本或在 `SKILL.md` 继续写死包名——前者与模板结构分叉，后者无法复用统一轮询与超时容错逻辑。

### Decision 2: `dev` 与 `build` 脚本增加 `--logLevel warn`

- **Decision**: 在 `package.json` 的 `scripts.dev` 与 `scripts.build` 中分别为 `tsdown` 添加 `--logLevel warn`，保持 `tsc -p tsconfig.build.json` 与 `pnpm run test:dist --reporter=minimal --silent=passed-only` 参数不变。
- **Rationale**: 本仓库 `tsdown.config.ts` 含 13 个宿主入口与 23 个浏览器产物，CLI 参数 `--logLevel warn` 覆盖全局与全部构建组日志器，可消除例行 info 日志噪音同时保留警告、错误及非零退出码。
- **Alternatives considered**: 修改 `tsdown.config.ts` 中每组配置添加 `logLevel: 'warn'`——不如 CLI 参数直接，且会导致构建配置与 `package.json` 脚本语义与模板不一致。

### Decision 3: 不迁移模板自有产物与非目标差异

- **Decision**: 不复制模板 `specs/` 历史文档，不覆盖 `.dsh/skills/real-device-test/`（包含本仓库多行定制测试），不改动历史 `changelogs/` 与既有 `specs/084-tests-scripts-constitution/`。
- **Rationale**: 这些文件属于各自仓库独立维护的内容或历史快照，保持各自事实源即可。

