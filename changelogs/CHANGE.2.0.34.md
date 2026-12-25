# Changelog

## [2.0.34] - 2026-12-25

## Unreleased

- 修复多会话或关闭重开后首次点击文件行号引用时 Markdown 渲染态未自动滚动高亮的问题：行导航键按 `(tabId, resourceAddress)` 隔离并随标签页生命周期清理，渲染正文未挂载时有限帧重试并在高亮成功后提交。
- 顶部路径栏在 Windows 下统一以反斜杠展示盘符与 UNC 路径，消除打开文件预览时先 `/` 后 `\` 的跳变。
- 「性能优化」行改用原「简洁模式」蓝紫渐变闪电图标；「简洁模式」行改用谷歌 Gemini 蓝紫粉渐变背景与白色四角星图标。
- Use repository-root relative paths (`.dsh/skills/release/scripts/`) for `wait-ci-run.sh` and `wait-npm-version.sh` in `.dsh/skills/release/SKILL.md`.
