# Quickstart: 右侧栏 Shell 卡片输入与选区交互增强

## 1. 本地质量门禁与单测

```sh
pnpm format && pnpm run full-check
```

预期结果：`tsc --noEmit`、`biome check .`、`vitest --project code`（含 [tests/client-terminal-shortcuts.test.ts](../../tests/client-terminal-shortcuts.test.ts) 新增纯函数用例）、`tsdown` 全量构建与 `vitest --project dist` 全部退出码为 `0`。

## 2. 四重隔离实机验证（DSH `0.3.0-rc.2`）

按 [real-device-test](../../.dsh/skills/real-device-test/SKILL.md) 搭建隔离环境并启动隔离 GUI 后，在右侧栏打开 Shell 卡片执行以下验证：

### 场景 A：选中文本直接删除与替换（US1）

1. 在 Git Bash 提示符输入 `echo hello world`。
2. 鼠标选中 `world` 后按 `Backspace`，确认仅 `world` 被删除、选区清除，保留 `$ echo hello `。
3. 重新输入并选中 `hello` 后按 `Delete`，确认仅 `hello` 被删除。
4. 选中一段命令文本后直接键入 `abc`，确认原选区被替换为 `abc`。
5. 复制 `foo`，选中命令中一段文本后按 `Ctrl+V`，确认选区被替换为 `foo` 且无选中高亮。
6. 选中历史输出行或提示符 `$ ` 本身后按 `Backspace`，确认选区清除且当前命令行内容不变。

### 场景 B：多行与折行命令上下切换（US2）

1. 在 Git Bash 中先执行一条历史命令 `echo prev-cmd`。
2. 通过 `Ctrl+V` 粘贴 3 行命令 `echo line1\necho line2\necho line3`，光标位于第 3 行。
3. 连续按 `↑`：前 2 次仅在当前命令第 3→2→1 行间上移光标，第 3 次（已在首行）切换回上一条历史命令 `echo prev-cmd`。
4. 再次粘贴 3 行命令并将光标移至第 1 行，连续按 `↓`：前 2 次移至第 2→3 行，到达末行后再按 `↓` 切回下一条历史状态。
5. 输入超长单行命令触发视口自动折行（至少 2 行），验证 `↑`/`↓` 同样先行内换行再切历史。

### 场景 C：`Ctrl+Z` 撤销与重做（US3）

1. 在 Git Bash 提示符输入 `echo alpha`，接着粘贴 ` beta`，然后鼠标选中 `alpha` 删除。
2. 连续按 `Ctrl+Z`：先恢复 `alpha`，再撤回 ` beta`，再撤回输入内容。
3. 按 `Ctrl+Y` 与 `Ctrl+Shift+Z`：验证可按步重做恢复编辑状态。
4. 运行 `sleep 10` 后按 `Ctrl+Z`，确认原生 `^Z` 放行。

### 场景 D：粘贴后 `$ ` 提示符保护（US4 / `I-001`）

1. 在 Git Bash 按 `Ctrl+V` 粘贴英文命令 `echo test` 并长按/连按 `Backspace` 超过 15 次，确认清空后 `$ ` 完整保留。
2. 按 `Ctrl+V` 粘贴中文文本 `你好世界` 并连按 `Backspace` 超过 12 次，确认 `$ ` 完整保留不被删除，随后输入 `echo ok` 回车可正常执行。

### 场景 E：基准回归与热卸载恢复

1. 验证有选区 `Ctrl+C` 复制并清选区、无选区 `Ctrl+C` 中断进程、只读/退出态允许复制禁止粘贴、对话输入框与文件树快捷键隔离。
2. 在插件管理页停用「侧栏能力增强」功能行，确认终端恢复宿主默认交互，全程控制台 `console.error` 与 `pageerror` 为 0。
