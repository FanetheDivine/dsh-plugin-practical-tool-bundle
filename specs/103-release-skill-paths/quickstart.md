# Quickstart: 统一 release skill 脚本调用路径

## 前置条件

- 位于特征 worktree 根目录（`fix/103-release-skill-paths`）。
- 已安装项目依赖（`pnpm install`）。

## 验证步骤

1. 核对 `.dsh/skills/release/SKILL.md` 步骤 4 与步骤 5 的 `sh` 命令块：
   - 分别使用 `.dsh/skills/release/scripts/wait-ci-run.sh <run-id>` 与 `.dsh/skills/release/scripts/wait-npm-version.sh`。
   - 全目录 `.dsh/skills/` 下不存在 `./scripts/` 调用路径。
2. 在仓库根目录执行脚本 `--help` 验证路径可直接解析：

   ```sh
   bash .dsh/skills/release/scripts/wait-ci-run.sh --help
   bash .dsh/skills/release/scripts/wait-npm-version.sh --help
   ```

   预期两个命令均退出 0 并输出对应 Usage 说明。
3. 核对 `CHANGELOG.md` 的 `## Unreleased` 已补充本次同步条目。
4. 运行全量质量门禁：

   ```sh
   pnpm format && pnpm run full-check
   ```

   预期全部检查通过，退出码为 0。
