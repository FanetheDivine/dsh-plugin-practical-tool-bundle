# Quickstart: 侧栏 Shell 卡片 Ctrl+C/V 快捷键增强与功能行更名

## Prerequisites

- 当前位于特性 worktree：`worktrees/086-shell-card-shortcuts`（分支 `feat/086-shell-card-shortcuts`）。
- 本机已安装 Node.js >= 24.9.0、pnpm 11.7.0 与 Chrome（供隔离实机 Playwright 测试使用）。

## 1. 本地门禁与单元测试

```sh
pnpm format && pnpm run full-check
```

预期结果：
- `tsc --noEmit`、`biome check`、`vitest --project code`（含新增 `tests/client-terminal-shortcuts.test.ts`）、`tsdown` 构建与 `vitest --project dist`（`package-pack` + `dist-freshness`）全部通过，退出码为 `0`。

## 2. 四重隔离实机验证（real-device-test）

按 `.dsh/skills/real-device-test/SKILL.md` 搭建完全隔离的同版本 DSH（`0.3.0-rc.2`）环境与独立 `test-workspace`，执行基准浏览器测试并追加本次专项场景验证：

### 场景 1：插件管理页中英文名称与热卸载

1. 在隔离 DSH 打开插件管理页中的「DSH实用工具组合包」详情。
2. 验证中文界面该行标题为「侧栏能力增强」，英文界面为 `Sidebar tools`，描述均包含 Shell 卡片 `Ctrl+C`/`Ctrl+V` 增强说明。

### 场景 2：右侧栏 Shell 卡片 `Ctrl+C` 有选区复制与清除选区

1. 打开右侧栏新建终端（Shell 卡片），执行输出命令（例如 `echo HELLO_SHELL_COPY`）。
2. 在终端内选中输出文本，按下 `Ctrl+C`。
3. 断言系统剪贴板内容包含选中文本、终端选区已清除、且终端未输出 `^C` 或中断运行中的命令。

### 场景 3：右侧栏 Shell 卡片无选区 `Ctrl+C` 发送中断

1. 在终端运行阻塞命令（如 `sleep 30` 或 `node -e "setInterval(()=>{},1000)"`），确保无选区。
2. 按下 `Ctrl+C`。
3. 断言前台进程收到中断信号并回到提示符。

### 场景 4：右侧栏 Shell 卡片 `Ctrl+V` 与 `Ctrl+Shift+V` 单次粘贴

1. 将单行命令与多行文本分别写入剪贴板。
2. 聚焦可写终端卡片，分别按下 `Ctrl+V` 与 `Ctrl+Shift+V`。
3. 断言文本单次准确粘贴到终端，不出现 `^V` 控制字符，不重复粘贴。

### 场景 5：只读/退出态边界、非终端区域隔离与热停用恢复

1. 在终端退出（执行 `exit`）后选中历史输出按 `Ctrl+C`：断言仍可复制；按 `Ctrl+V`：断言不触发写入且控制台零报错。
2. 在对话输入框与右侧文件树内按 `Ctrl+C`/`Ctrl+V`：断言各自原生行为不受影响。
3. 禁用「侧栏能力增强」行后在终端选中文本按 `Ctrl+C`：断言恢复宿主原生行为（不执行插件复制逻辑），全程 `console.error` 与 `pageerror` 为 0。

### 清理

验证完成后执行 `gui-down.sh` 停止隔离 GUI 并清理隔离临时目录。
