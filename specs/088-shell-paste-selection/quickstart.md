# Quickstart: 侧栏 Shell 卡片粘贴后清除内容选中态

## Prerequisites

- 当前位于特性 worktree：`worktrees/088-shell-paste-selection`（分支 `fix/088-shell-paste-selection`）。
- 本机已安装 Node.js >= 24.9.0、pnpm 11.7.0 与 Chrome（供隔离实机 Playwright 测试使用）。

## 1. 本地门禁与单元测试

```sh
pnpm format && pnpm run full-check
```

预期结果：
- `tsc --noEmit`、`biome check`、`vitest --project code`（含 `tests/client-terminal-shortcuts.test.ts` 新增的粘贴完成计划用例）、`tsdown` 构建与 `vitest --project dist` 全部通过，退出码为 `0`。

## 2. 四重隔离实机验证（real-device-test）

按 `.dsh/skills/real-device-test/SKILL.md` 搭建完全隔离的同版本 DSH（`0.3.0-rc.2`）环境与独立 `test-workspace`，执行基准浏览器测试并追加本次专项场景验证：

### 场景 1：Git Bash 单行粘贴无选中高亮

1. 打开右侧栏 Shell 卡片并启动 `bash`。
2. 复制单行命令（如 `echo PASTED_ONE`），在终端内按 `Ctrl+V`。
3. 断言命令在提示符后单次出现、无 `^V` 控制字符、无选中高亮，连续键入字符无重复输入。

### 场景 2：Git Bash 多行粘贴保持单次插入且无高亮

1. 复制多行文本（如 `echo LINE1\necho LINE2`），在终端内按 `Ctrl+V`。
2. 断言两行文本均插入当前命令缓冲区且未执行，插入后无选中高亮。
3. 按回车后两行按顺序执行。

### 场景 3：未启用括号粘贴终端无额外输入

1. 在 `cmd.exe` 与 Windows PowerShell 终端中分别复制单行文本并按 `Ctrl+V`。
2. 断言文本单次粘贴，无额外转义序列、控制字符或选中高亮。

### 场景 4：既有边界与热停用回归

1. 只读/已退出终端的 `Ctrl+C` 复制与 `Ctrl+V` 抑制保持正常。
2. 对话输入框与文件树内粘贴不受影响。
3. 停用「侧栏能力增强」后终端恢复宿主原生快捷键行为。
4. 全程 `console.error` 与 `pageerror` 为 0。

### 清理

验证完成后执行 `gui-down.sh` 停止隔离 GUI 并清理隔离临时目录。
