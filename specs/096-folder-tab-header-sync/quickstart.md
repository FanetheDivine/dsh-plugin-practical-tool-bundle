# Quickstart: 验证插件文件夹 Tab 顶栏同步与 Ctrl+F 搜索

## 1. 本地门禁检查

在特性 worktree 根目录执行：

```sh
pnpm format && pnpm run full-check
```

预期结果：类型检查、biome lint、`test:code`、`tsdown` 构建、`tsc` 类型声明与 `test:dist` 全部通过，退出码为 0。

## 2. 四重隔离实机验证

按照 `.dsh/skills/real-device-test/SKILL.md` 启动隔离环境与 GUI：

```sh
eval "$(bash .dsh/skills/real-device-test/scripts/setup-env.sh --export "$(pwd)" "rdt-096-$(date +%Y%m%d-%H%M%S)")"
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)
eval "$(bash .dsh/skills/real-device-test/scripts/gui-up.sh "$RDT_PROFILE")"
```

验证步骤与预期：

1. **打开工作区子目录与工作区外目录的插件文件夹 Tab**：
   - 顶栏依次显示常驻路径输入框、刷新按钮、搜索按钮与外部应用打开按钮（宿主有可用应用时）。
   - DOM 中不存在 `data-dsh-sft-dir-home`（「返回工作区」按钮）。
2. **验证刷新按钮**：
   - 展开子目录后在磁盘新建文件并点击刷新，新文件立即可见且原展开状态不变。
   - 搜索态下新增匹配文件并点击刷新，搜索结果计数与结果树同步更新。
3. **验证目录内搜索与设置**：
   - 点击顶栏搜索按钮，搜索栏展开并聚焦输入框；再次点击收起并保留搜索词与结果。
   - 输入文件名片段（如 `sample`）与含 `/` 相对路径片段（如 `src/sample`），确认结果计数、祖先目录自动展开、`<mark>` 高亮及点击文件在右侧栏打开。
   - 在工作区外目录执行同样搜索，确认可正确搜出并打开文件。
   - 打开搜索设置弹窗，验证 `.gitignore` 复选框、新增排除规则、启停与删除、还原默认及关闭后按新规则重搜；切换隐藏项开关，验证隐藏文件显隐。
   - 按 `Escape` 关闭设置弹窗或清空当前搜索词。
4. **验证外部应用打开按钮**：
   - 确认按钮渲染与原生 `files` Tab 风格一致，悬停显示默认应用提示；多应用时展开下拉菜单并选择应用，确认菜单关闭且默认选择同步持久化到 `localStorage['dsh.open-in-app.choice']`。
5. **验证 `Ctrl+F`（macOS `Cmd+F`）双 Tab 与隔离边界**：
   - 在原生 `files` Tab 内（文件树行、空白区、顶部路径栏输入框）按 `Ctrl+F`，展开并聚焦原生搜索框（已有词时全选）。
   - 在插件文件夹 Tab 内（文件树行、空白区、顶部路径栏输入框）按 `Ctrl+F`，展开并聚焦插件搜索框（已有词时全选）。
   - 分栏同时打开原生 `files` Tab 与插件文件夹 Tab，分别在两栏按 `Ctrl+F`，仅当前栏搜索框响应。
   - 在代码编辑器（`.cm-editor`）、终端卡片（`.xterm`）与对话输入框内按 `Ctrl+F`，不触发文件树搜索。
6. **回归已有实机测试与零报错**：
   - 运行 `node .dsh/skills/real-device-test/scripts/browser-test.mjs` 全量通过。
   - 全程 `console.error` 与 `pageerror` 为 0。
