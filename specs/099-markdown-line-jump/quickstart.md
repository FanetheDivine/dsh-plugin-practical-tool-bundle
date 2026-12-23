# Quickstart Validation: Markdown 文件行号跳转高亮修复与提示词标签标识

## 1. 单元与全量构建门禁

在当前 worktree 根目录执行：

```sh
pnpm format && pnpm run full-check
```

预期：类型检查、Biome lint、全部源码单元测试（含 `tests/client-sidebar-line-navigation.test.ts` 与 `tests/codex-behavior.test.ts`）、构建与产物打包校验均退出码为 0。

## 2. 隔离实机端到端验证（Real-Device: DSH）

按照 `.dsh/skills/real-device-test/SKILL.md` 准备隔离目录（同版本独立 `@deepseek-ai/dsh`、独立 `DSH_HOME`、独立 profile、仓外 workspace）并加载本 worktree 的插件产物，启动 DSH Web 服务后通过浏览器自动化（Chrome DevTools MCP）验证：

1. **首次打开未缓存文件并跳转高亮**：
   - 在隔离会话中展示指向仓外工作区多行源文件的 Markdown 链接 `[sample.ts:60-70](<workspace>/sample.ts#L60-L70)`。
   - 点击该链接，确认右侧栏打开可编辑代码视图（`.dsh-sft-cm-host`），第 60 行进入可视区域，对应 `.cm-line` 具有 `data-textpreview-mark="60"` 且 `getComputedStyle` 命中 `dsh-sft-reveal-line-*` 动画。
   - 等待约 2.2 秒后确认 `data-textpreview-mark` 自动清除。
2. **已打开文件重复点击相同行号与不同行号**：
   - 将 `.cm-scroller` 滚动回顶部（`scrollTop = 0`）。
   - 再次点击 `[sample.ts:60-70]`，确认重新滚动使第 60 行居中可见并重新出现高亮标记与动画。
   - 1 秒内再次点击同一链接，确认 `data-dsh-sft-mark-phase` 在 `a` / `b` 间切换，重新触发动画。
   - 点击 `[sample.ts:120]`，确认跳转并高亮第 120 行。
3. **切换 Tab 恢复不误触发**：
   - 打开第二个文件 Tab，再切回 `sample.ts` Tab，确认不再新增 `data-textpreview-mark` 也不重跳行号。
