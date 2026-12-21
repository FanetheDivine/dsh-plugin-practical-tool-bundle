# Quickstart: 简洁模式系统提示词文件引用格式

## Prerequisites

- 当前位于 `worktrees/089-concise-file-ref-prompt` 工作树，已安装依赖（`pnpm install`）。

## Automated Verification

1. 运行格式化与全量质量门禁：

   ```sh
   pnpm format && pnpm run full-check
   ```

2. 预期结果：
   - 类型检查（`tsc --noEmit`）退出码 `0`。
   - Biome lint（`biome check .`）退出码 `0`。
   - 源码单测（`pnpm test:code`，含 `tests/codex-behavior.test.ts` 与 `tests/lite-preset.test.ts`）全部通过，其中 `codex-behavior` 五段总词数处于 `501`–`700` 词区间。
   - 构建与产物测试（`pnpm build`，含 `dist/codex-behavior.mjs`、`package-pack` 与全量产物新鲜度校验）全部通过，退出码 `0`。

## Optional Real-Device Spot Check

如需在隔离 DSH 宿主中人工抽检模型回复与点击跳转体验（参考 `.dsh/skills/real-device-test/SKILL.md`）：

1. 启动独立 `DSH_HOME` 与独立工作区的同版本隔离 DSH 实例并装载本插件。
2. 新建「简洁模式」会话，向模型询问工作区中某个文件的具体函数位置。
3. 核对模型回复中的文件引用采用 `[label](/abs/path#L<n>)` 或 `[label](/abs/path#L<n>-L<m>)`（不含 `file://`），且点击链接可在侧栏打开文件并定位到对应行。
