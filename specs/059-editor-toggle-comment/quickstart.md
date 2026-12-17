# Quickstart: 编辑态快捷键切换注释

## 前置条件

- 依赖已安装：在 worktree 根目录执行 `pnpm install --frozen-lockfile`。
- 代码变更完成并已执行 `pnpm format && pnpm check`。

## 自动验证

```sh
pnpm test:code -- tests/client-editor-comment.test.ts
pnpm format
pnpm check
pnpm build
```

预期结果：

- 注释切换单元测试全部通过。
- 类型检查、lint 与全部代码测试通过。
- 构建与产物测试通过。

## 手工场景

在真实 DSH 宿主打开右侧文件栏编辑态，逐项验证：

1. TypeScript 单行：光标放在 `const a = 1;` 行，按 `Ctrl+/`，变成 `// const a = 1;`；再按一次恢复。
2. Shift 组合：按 `Ctrl+Shift+/`（产生 `Ctrl+?`），结果与 `Ctrl+/` 一致；macOS 使用 `Cmd` 组合。
3. 多行缩进：选中缩进不同的两行，按快捷键，每行在自身缩进后添加注释；再按一次恢复。
4. 空行与部分选中：选区内有空行时跳过空行；只选中一行部分文本时注释整行。
5. 混合状态：选中已注释行与未注释行，按快捷键后全部非空行带注释；再按一次全部取消。
6. 多光标：两个光标分别位于已注释行与未注释行，按快捷键后已注释行取消注释、未注释行添加注释。
7. 语言语法：依次验证 Python 与 `.env` 使用 `#`，SQL 使用 `--`，HTML/CSS 使用 `<!-- -->` 与 `/* */`，JSON/JSONC 使用 `//`，Dockerfile 与 `.gitignore` 使用 `#`。
8. 块注释：HTML 选中部分文本按快捷键包裹选中文本；无选区时包裹当前行；再次按下恢复。
9. 纯文本：`.txt` 文件按快捷键内容不变。
10. 只读与预览：只读文件、草稿渲染预览与 Diff 左侧只读面板按快捷键内容均不变。
11. 撤销与保存状态：按快捷键后出现未保存标记，`Ctrl/Cmd+Z` 一次撤销整次切换，未保存状态随内容恢复。
