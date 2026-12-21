# Changelog

## [2.0.26] - 2026-12-21

## Unreleased

### Changed

- 简洁模式：在 `codex-behavior` 的 `## Communication` 提示词中增加文件引用规则，要求使用标准 Markdown 链接、省略 `file://` 的文件系统绝对路径与 GitHub `#L<n>`/`#L<n>-L<m>` 行号片段。
- 迁移插件模板 Spec Kit 流程与全部 `speckit-*` 技能：移除 `speckit-checklist` 与 `checklist-template.md`，新增 `research-template.md`，精简 `spec-template.md` 与 `plan-template.md`，全量对齐 11 个 `.dsh/skills/speckit-*` 技能（含分支末段校验、前置产物拦截、分阶段提交与密钥防泄、`speckit-worktree-finish` 主工作区拦截与 deliver 模式禁止强删及 `research.md` 公开引用约束），并同步 `AGENTS.md` 与 `docs/development.md`

### Fixed

- 修复右侧栏 Shell 卡片 `Ctrl+V` 粘贴后内容保持选中高亮的问题，粘贴内容保持普通输入状态并清除隐藏输入框残留。
