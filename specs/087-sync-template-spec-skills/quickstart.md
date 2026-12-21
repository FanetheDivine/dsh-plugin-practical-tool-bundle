# Quickstart: 迁移插件模板 Spec Kit 流程与技能集验证

## 前置条件

- 位于 `chore/087-sync-template-spec-skills` worktree。
- Node.js >= 24.9，pnpm 11，已安装依赖。

## 验证步骤

1. **校验 `.specify/templates/` 与模板仓库一致**：
   - 确认存在 `constitution-template.md`、`plan-template.md`、`research-template.md`、`spec-template.md`、`tasks-template.md` 共 5 个文件，且不存在 `checklist-template.md`。
   - 比对上述 5 个模板文件与 `<dsh-plugin-template>/.specify/templates/`，diff 为空。
2. **校验 `.dsh/skills/` 技能对齐**：
   - 确认 `.dsh/skills/speckit-checklist` 已删除。
   - 比对 `.dsh/skills/speckit-*` 共 11 个技能目录与 `<dsh-plugin-template>/.dsh/skills/speckit-*`，diff 为空。
   - 核对 `.dsh/skills/release/SKILL.md` 保留 `dsh-plugin-practical-tool-bundle`，`.dsh/skills/real-device-test/` 保留组合包实机用例。
3. **校验旧流程残留与公开引用**：
   - 在 `specs/` 与 `changelogs/` 之外搜索 `speckit-checklist`、`checklist-template`、`Open Decisions`、`Review Record`，结果为 0 处。
   - 确认跟踪文件不含本机绝对盘符路径。
4. **运行全量质量门禁**：
   ```sh
   pnpm format && pnpm run full-check
   ```
   预期：退出码为 0，`git diff origin/main -- src/` 输出为空。
