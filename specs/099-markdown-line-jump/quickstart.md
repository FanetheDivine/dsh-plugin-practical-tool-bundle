# Quickstart Validation: Markdown 文件行号跳转高亮修复与提示词标签标识

## 1. 单元与全量构建门禁

在当前 worktree 根目录执行：

```sh
pnpm format && pnpm run full-check
```

预期：类型检查、Biome lint、全部源码单元测试（含 `tests/client-sidebar-line-navigation.test.ts`、`tests/client-sidebar-markdown-line-map.test.ts` 与 `tests/codex-behavior.test.ts`）、构建与产物打包校验均退出码为 0。

## 2. 隔离实机端到端验证（Real-Device: DSH）

按 `.dsh/skills/real-device-test/SKILL.md` 启动四重隔离 DSH GUI 并验证：

1. **代码文件跳转至视口顶部并高亮**：
   - 首次点击 `[long-sample.ts:60-70]`，确认打开可编辑视图、第 60 行滚至 `.cm-scroller` 顶部并触发 2 秒渐隐动画。
   - 滚回顶部后再次点击 `[long-sample.ts:60-70]` 与 2 秒内连击，确认重新滚顶并切换动画相位 `a`/`b`；点击 `[long-sample.ts:120]` 与 `[long-sample.ts:9999]`（钳制 180）；切 Tab 返回 0 误闪。
2. **Markdown 文件渲染态首次打开跳转至顶部并高亮**：
   - 点击 `[guide.md:60-70]`，确认打开在宿主 Markdown 渲染态（存在 `[data-document-markdown]`），第 60 行对应元素具有 `[data-dsh-sft-md-mark="60"]`、滚动至 `[data-textpreview-body]` 顶部并触发 2 秒主题色渐隐动画，约 2 秒后自动清除。
3. **Markdown 源码态自动切回渲染态并高亮**：
   - 点击顶栏将 `guide.md` 切至「源码」编辑态（确认不自动回弹）。
   - 再次点击聊天区 `[guide.md:95]`，确认自动切回 Markdown 渲染态，第 95 行对应元素滚动至视口顶部并高亮 2 秒。
4. **Markdown 渲染态重复点击同行号与切 Tab 防误闪**：
   - 手动滚回顶部后再次点击 `[guide.md:95]`，确认重新滚顶并切换动画相位重启高亮。
   - 切至其他 Tab 再切回 `guide.md`，确认 0 次误闪高亮且控制台 0 报错。
