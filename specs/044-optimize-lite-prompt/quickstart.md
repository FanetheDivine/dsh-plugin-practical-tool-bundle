# Quickstart: 优化简洁模式系统提示词验证指南

## 前置条件

- 当前工作目录在 feature worktree（`worktrees/044-optimize-lite-prompt`）。
- 已安装依赖（`node_modules` 可用；若 worktree 尚未安装，先执行 `pnpm install`）。

## 1. 单元测试与质量门禁

```bash
pnpm format
pnpm run full-check
```

预期结果：
- `pnpm typecheck` 通过（0 错误）。
- `pnpm lint` 通过（0 错误）。
- `pnpm test:code` 全部通过，其中 `tests/codex-behavior.test.ts` 验证 5 段段名、段序（100–140）、逐字文本、无模型名/品牌名/插值、核心约束规则、词数预算与卸载释放 5 次。
- `pnpm build` 产出最新 `dist/codex-behavior.mjs` 与类型声明，`pnpm test:dist`（含 `package-pack` 与 `dist-freshness`）全部通过。

## 2. 真实浏览器端到端实测

1. 搭建隔离测试 profile（复用 `real-device-test` 脚本）：

```bash
bash .dsh/skills/real-device-test/scripts/setup-env.sh "$(pwd)" rdt-lite-prompt-044
```

2. 启动隔离 profile 的真实 DSH Web GUI：

```bash
eval $(bash .dsh/skills/real-device-test/scripts/gui-up.sh rdt-lite-prompt-044)
```

3. 使用 Playwright 打开 `$RDT_GUI_URL`：
   - 确认页面正常加载且无控制台报错；
   - 选择预设「简洁模式」（`lite`）新建会话；
   - 连续发送两轮消息，确认两轮均收到回复；
   - 读取 profile 目录下 `requests.jsonl`，断言：
     - 两轮请求均包含 5 段方案 A 英文全文；
     - 5 段顺序严格为 `## Scope and changes` → `## Actions and risk` → `## Execution and decisions` → `## Verification and honesty` → `## Communication`；
     - 5 段位于身份句之后、工具规则段之前；
     - 两轮请求系统提示词逐字静态一致；
     - 系统提示词中不含 `{{` 占位符，5 段正文不含模型名或品牌名。

4. 清理测试环境：
   - 停止 GUI 进程（按端口 PID 结束）；
   - 删除临时 profile 目录 `~/.dsh/profiles/rdt-lite-prompt-044`。
