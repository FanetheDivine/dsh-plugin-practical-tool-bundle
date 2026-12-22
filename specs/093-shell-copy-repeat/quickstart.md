# Quickstart: 右侧栏 Shell 卡片复制保留选区与粘贴/撤销连按

## 前提

- 在仓库 worktree 中完成依赖安装：`pnpm install`。
- 隔离实机验证按 [real-device-test](../../.dsh/skills/real-device-test/SKILL.md) 准备独立 `@deepseek-ai/dsh`、独立 `DSH_HOME`、独立 profile 与仓库外 workspace。

## 纯 Node 单元测试

```sh
pnpm test:code -- tests/client-terminal-shortcuts.test.ts
```

预期：复制决策返回保留选区语义、粘贴 `repeat` 返回粘贴动作、`TerminalUndoDispatcher` 连续请求基于预期快照推进及失效边界全部通过。

## 质量门禁

```sh
pnpm format && pnpm run full-check
```

预期：退出码 0，类型检查、lint、源码单测、构建与产物测试全部通过。

## 隔离实机验证

1. 启用「侧栏能力增强」功能行，打开右侧栏 Shell 卡片（Git Bash）。
2. 拖选终端文本并按 `Ctrl+C`（macOS `Cmd+C`）：剪贴板写入选中文本，选区高亮保留；再次按复制仍复制同一片段且不发送中断。
3. 复制后点击终端其他位置或键入字符：选区按既有规则清除，选中命令行文本仍可直接删除或替换。
4. 将多行文本复制到剪贴板，按住或快速连按 `Ctrl+V` 3 次：文本依次插入 3 次，无选中高亮且多行不逐行执行。
5. 输入多步可撤销编辑后按住或快速连按 `Ctrl+Z`：每一步按顺序撤销，历史耗尽后无多余输入或提示符损坏。
6. 在只读或运行 `sleep 10` 的终端中连按粘贴与撤销：保持只读抑制与原生信号放行；控制台报错为 0。
7. 停用「侧栏能力增强」功能行：Shell 卡片恢复宿主原生行为。
