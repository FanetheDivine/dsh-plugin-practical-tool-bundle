# Quickstart: 验证模板 Spec Kit 与前端风格约束同步

## Prerequisites

- 位于特性 worktree `worktrees/057-sync-template-spec`
- 已安装依赖（`pnpm install --frozen-lockfile`）

## Verification Steps

1. **检查 `.specify/` 跟踪文件清单（目标 13 个文件）**:

   ```bash
   git ls-files .specify
   ```

   预期输出恰好包含：`.specify/constitution.md`、`.specify/worktree-config.yml`、5 个 `.specify/templates/*.md` 与 6 个 `.specify/scripts/*.sh`。

2. **检查无残留旧路径与上游 hook 引用**:

   - 在 `specs/`、`changelogs/` 与 `tests/client-sidebar-file-tools.test.ts` 之外搜索 `.specify/memory`、`extensions.yml`、`integrations`、`init-options.json`、`resolve-template.sh`、`check-prerequisites.sh`、`setup-plan.sh`、`setup-tasks.sh`、`extensions/worktree`，结果均为 0 处。
   - 在 `.dsh/skills/` 中搜索 `extensions.yml` 与 `hooks.`，结果为 0 处。

3. **运行代码检查、测试与构建产物测试**:

   ```bash
   pnpm format && pnpm full-check
   ```

   预期退出码为 0，包含 `tests/sync-main.test.ts`（16 项）与 `tests/worktree-extension.test.ts`（覆盖 `--abandon` 关闭 PR 与删除远程分支）全部通过。

4. **验证 `src/` 无改动**:

   ```bash
   git diff origin/main -- src/
   ```

   预期输出为空。
