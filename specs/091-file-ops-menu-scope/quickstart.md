# Quickstart: 限定右侧文件树上下文菜单作用域

## Prerequisites

- 当前位于特性 worktree：`worktrees/091-file-ops-menu-scope`（分支 `fix/091-file-ops-menu-scope`）。
- 本机已安装 Node.js >= 24.9.0、pnpm 11.7.0 与 Chrome。

## 1. 本地门禁与单元测试

```sh
pnpm format && pnpm run full-check
```

预期结果：
- `tsc --noEmit`、`biome check`、`vitest --project code`（含 `tests/client-sidebar-file-ops.test.ts` 的菜单作用域过滤用例）、`tsdown` 构建与 `vitest --project dist` 全部通过，退出码为 `0`。

## 2. 四重隔离实机验证（real-device-test）

按 `.dsh/skills/real-device-test/SKILL.md` 搭建完全隔离的同版本 DSH（`0.3.0-rc.2`）环境与独立 `test-workspace`，执行基准浏览器测试并验证以下专项场景：

### 场景 1：对话区 Markdown 文件链接右键不显示文件树菜单项

1. 在对话中使页面渲染模型输出的文件链接按钮（`button.GRA1Wq_fileMention.GRA1Wq_fileLink`），并确保该文件路径在工作区文件树中存在。
2. 右键点击该按钮触发上下文菜单。
3. 断言弹出的菜单仅含宿主原生操作项，不包含「新建文件」「新建文件夹」「复制」「粘贴」「重命名」「删除」「在新tab打开」。

### 场景 2：文档预览顶栏路径标签与工具行右键不显示文件树菜单项

1. 在右侧栏打开任意文件文档预览，右键点击顶栏路径标签（或对话区工具调用行中的文件引用）。
2. 断言弹出的上下文菜单不包含插件的文件树管理操作项。

### 场景 3：右侧文件树与目录浏览 Tab 右键操作正常

1. 在原生文件页分别对文件行、子文件夹行、空白区域触发右键菜单，验证对应操作项完整出现且工作区根目录无「重命名」「删除」「在新tab打开」。
2. 在子文件夹行点击「在新tab打开」进入目录浏览 Tab，再对其内文件行、子文件夹行与空白区域右键，验证菜单操作正常。
3. 停用「侧栏能力增强」后复测，确认清理无残留且全程 `console.error` 与 `pageerror` 为 0。

### 清理

验证完成后执行 `gui-down.sh` 停止隔离 GUI 并清理隔离临时目录。
