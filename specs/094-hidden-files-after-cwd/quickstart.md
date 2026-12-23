# Quickstart: change_workdir 后侧边栏保持显示隐藏文件

## 前置条件

- 在特性 worktree 中执行验证命令。
- 隔离实机测试工作区位于仓库与 worktree 之外，根目录与目标子目录均包含以 `.` 开头的隐藏文件。

## 自动化验证

```sh
pnpm format && pnpm run full-check
```

期望：类型检查、lint、源码单测、构建与产物测试全部通过，退出码为 0。

## 隔离实机验证

1. 按 `.dsh/skills/real-device-test/SKILL.md` 搭建同版本隔离 DSH 环境与隔离工作区，在工作区根目录与子目录 `sub/` 下分别创建 `.hidden-root` 与 `.hidden-sub`。
2. 启动隔离 GUI 并打开会话，检查右侧「文件」Tab 显示 `.hidden-root`，且 `button[data-files-show-hidden]` 的 `aria-pressed` 为 `true`。
3. 在会话中调用 `change_workdir` 切换到 `sub`，等待侧栏文件树刷新至 `sub`。
4. 期望：侧栏显示 `.hidden-sub`，`button[data-files-show-hidden]` 的 `aria-pressed` 仍为 `true`。
5. 在 `sub` 点击 `button[data-files-show-hidden]` 关闭显示隐藏项，检查 `.hidden-sub` 隐藏，且后续触发同步后仍保持隐藏状态；全程无 `console.error` 与 `pageerror`。
