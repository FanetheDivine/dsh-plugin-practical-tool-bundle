# Quickstart: 多会话与重开标签页首次行号高亮验证

## 前置条件

1. 在当前 worktree 运行质量门禁并确保 `dist/` 新鲜：
   ```sh
   pnpm format && pnpm run full-check
   ```
2. 本机已安装 Chrome 浏览器。

## 步骤 1：纯 Node 单元测试验证

```sh
pnpm test:code tests/client-sidebar-line-navigation.test.ts
```

预期结果：所有用例通过，覆盖跨会话同 `tabId` 隔离、同文件多副本标签页隔离、缺省值回退与 `AbortSignal` 生命周期清理。

## 步骤 2：搭建四重隔离实机 DSH 环境

```sh
eval "$(bash .dsh/skills/real-device-test/scripts/setup-env.sh --export "$(pwd)" "rdt-105-$(date +%Y%m%d-%H%M%S)")"
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)
```

预期结果：四重隔离检查与 A1–A3 后端装载校验退出码为 0。

## 步骤 3：准备测试 Markdown 文件并启动隔离 GUI

1. 在 `$RDT_WORKSPACE/.specify/constitution.md` 写入含多节标题、列表与表格的 96 行示例文档，在 `$RDT_WORKSPACE/src/sample.ts` 保证至少 40 行内容。
2. 调整隔离 profile 目录下的 `mock-provider.mjs`，使其回复包含 `mock：已收到` 以及指向示例 `.specify/constitution.md#L60-L70`、`src/sample.ts#L30`、`README.md` 的 Markdown 链接。
3. 启动隔离 GUI 并运行基线浏览器回归：
   ```sh
   eval "$(bash .dsh/skills/real-device-test/scripts/gui-up.sh "$RDT_PROFILE")"
   node .dsh/skills/real-device-test/scripts/browser-test.mjs
   ```

## 步骤 4：专项端到端场景验证

1. **跨会话 Markdown 首次点击**：
   - 会话 1 发送消息并点击 `README.md`（在右侧栏打开 `tab2`）。
   - 新建会话 2 发送消息，首次点击 `[constitution.md:60-70]`。
   - 预期：右侧栏以宿主 Markdown 渲染态打开（存在 `[data-document-markdown]`），首次即出现 `[data-dsh-sft-md-mark="60"]` 且 `[data-textpreview-body]` 的 `scrollTop > 0`；2 秒后高亮标记自动清除。
2. **重复点击重启高亮**：
   - 再次点击 `[constitution.md:60-70]`。
   - 预期：立即重新出现 `[data-dsh-sft-md-mark="60"]` 且 `data-dsh-sft-mark-phase` 交替切换。
3. **跨会话代码文件首次点击**：
   - 在会话 2 点击 `[sample.ts:30]`。
   - 预期：右侧栏以可编辑代码视图打开，第 30 行首次即滚动定位并出现 `[data-textpreview-mark="30"]`。
4. **切 Tab 重挂不误闪 & 关闭重开首次高亮**：
   - 在会话 2 从 `sample.ts` 切回 `constitution.md` 标签页，预期不重新出现 `[data-dsh-sft-md-mark]`。
   - 关闭 `constitution.md` 标签页后再次点击 `[constitution.md:60-70]`，预期首次打开即展示渲染态并滚动高亮。

## 步骤 5：停止与清理（用户实测完成后执行）

```sh
bash .dsh/skills/real-device-test/scripts/gui-down.sh "$RDT_PROFILE"
rm -rf "$RDT_RUN_ROOT"
```
