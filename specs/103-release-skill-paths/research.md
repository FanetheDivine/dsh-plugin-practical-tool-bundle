# Research: 统一 release skill 脚本调用路径

## Repository Findings

- `.dsh/skills/release/SKILL.md` 第 9 行要求在 `main` 分支的主工作区（仓库根目录）执行，`git pull`、`pnpm i` 与 `pnpm run release` 均以仓库根目录为工作目录；第 28 行与第 34 行在 `sh` 代码块中分别使用 `./scripts/wait-ci-run.sh <run-id>` 与 `./scripts/wait-npm-version.sh`。
- 两个脚本实际位于 `.dsh/skills/release/scripts/wait-ci-run.sh` 与 `.dsh/skills/release/scripts/wait-npm-version.sh`，且仓库根目录存在 `scripts/` 目录（含 `scripts/release-archive.mjs`）。
- 加载 skill 时，DSH 注入 `<skill_resources>` 提示 `Resolve relative paths mentioned by this skill against the base directory before using them.`，基目录为 `.dsh/skills/<name>`；在 `sh` 代码块中写 `./scripts/...` 易被直接当成仓库根目录下的 `./scripts/...` 执行。
- 仓库其余包含脚本调用的 skill 均在 `sh` 代码块中使用仓库根目录相对路径：
  - `.dsh/skills/speckit-worktree-create/SKILL.md` 与 `.dsh/skills/speckit-worktree-finish/SKILL.md` 使用 `.specify/scripts/...`。
  - `.dsh/skills/real-device-test/SKILL.md` 在 `sh` 代码块中使用 `.dsh/skills/real-device-test/scripts/...`，仅在 Markdown 文档链接中使用相对 skill 基目录的 `references/cases.md` 与 `references/pitfalls.md`。
- 本仓库 `CHANGELOG.md` 当前仅包含 `# Changelog` 标题（上一版变更已归档至 `changelogs/CHANGE.2.0.33.md`）；按 `.specify/constitution.md` 原则 III 与 `speckit-worktree-finish` 约定，本分支需在 `CHANGELOG.md` 的 `## Unreleased` 下补充本次同步条目。
- 约束核对（`.specify/constitution.md`）：
  - 原则 II：禁止测试仓库或工作流 shell 脚本、静态文案；本变更仅涉及 skill 文档与 `CHANGELOG.md`，交付门禁为原则 IV 的 `pnpm format && pnpm run full-check`。
  - 原则 V：仓库内全部路径使用仓库相对路径，禁止本机绝对路径。
  - 原则 VII：`.dsh/skills/*/SKILL.md` 属于规范范围，命令片段保持简洁可读。
