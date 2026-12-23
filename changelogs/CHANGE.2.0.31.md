# Changelog

## [2.0.31] - 2026-12-23

## Unreleased

### Fixed

- 「侧栏能力增强」修复点击对话区带行号 Markdown 文件链接后缺少高亮与首次异步加载定位偏移的问题，代码视图与 Markdown 渲染态统一滚动至视口顶部并展示 2 秒主题色渐隐高亮；点击 `.md` / `.markdown` 行号链接时自动保持或切回渲染态定位对应块/列表项/表格行/代码行，并基于 `navigation.revision` 支持同行重复点击重启淡出动画与切换 Tab 防误闪

### Changed

- 将全部 `@deepseek-ai/dsh-*` 依赖与传递核心包对齐升级至 `@deepseek-ai/dsh@0.3.0-rc.5`；「Agent优化」的「精简工具 Schema」（`slimToolSchema`）扩展移除 `bash` 与 `pwsh` 的 `description` 参数及顶层描述引导句，并在回调入口剥离空白或非字符串 `description`，与 `changeWorkdir` 及 `bashInsteadOfPwsh` 共享可逆原地补丁安全协同
- 简洁模式 `codex:communication` 文件引用提示词保持 GitHub `#L` 链接目标格式，示例标签补充 `:行号` / `:起始行-结束行` 标识（如 `[file.ts:10](/abs/path#L10)`、`[file.ts:10-20](/abs/path#L10-L20)`）
- `pnpm build` 与 `pnpm dev` 为 `tsdown` 传入 `--logLevel warn`，抑制正常构建与热重建的 info 级冗余输出，保留警告与错误
- 新增 `.dsh/skills/release/scripts/wait-npm-version.sh` 轮询 npm 上的包版本直到与 `package.json` 一致；`wait-ci-run.sh` 移入 `.dsh/skills/release/scripts/`，`release` skill 通过相对路径 `./scripts/` 调用两个脚本，并同步移除 `docs/development.md` 中的旧路径说明
