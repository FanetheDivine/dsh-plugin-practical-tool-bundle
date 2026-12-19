# Quickstart: 验证测试重构、隔离实机与宪章治理

**Feature**: `test/080-quality-and-governance` | **Date**: 2026-12-19

## 前置条件

- 当前位于 worktree `worktrees/080-quality-and-governance`（分支 `test/080-quality-and-governance`）。
- Node.js >= 24.9，pnpm 11，本机已安装 Chrome（供 Playwright 实机浏览器测试使用）。
- 隔离实机首次执行需要访问 npm registry 以在临时目录安装与 `package.json` 同版本的 `@deepseek-ai/dsh`。

## 1. 全量代码与产物门禁验证

```bash
pnpm format && pnpm run full-check
```

预期结果：
- `typecheck`、`lint`、`test:code`、`build`、`test:dist` 全部退出码为 0。
- `pnpm test:code` 仅包含插件函数输入输出与边界测试及 `dependency-versions.test.ts`，零 shell 脚本、零 README 检查、零假 DOM/静态渲染、零真实短延时。
- `pnpm test:dist` 校验 `package-pack.test.ts` 与全量 `dist-freshness` 通过。

## 2. 零环境假设与反模式核查

```bash
# 连续运行 2 次确认无状态残留、无时序抖动
pnpm test:code && pnpm test:code
```

预期结果：
- 连续两次全绿，确定性无抖动。
- 仓库 `tests/` 下不包含 `renderToStaticMarkup`、`README.md` 读取、CSS 常量像素断言、`probeGitBash()` 宿主机直接调用或 shell 脚本子进程测试。

## 3. 隔离 DSH 实机端到端验证

```bash
# 1. 初始化完全隔离的同版本 DSH、独立 DSH_HOME、独立 profile 与独立非仓库 workspace
eval "$(bash .dsh/skills/real-device-test/scripts/setup-env.sh --export "$(pwd)" "rdt-080-verify")"

# 2. 验证隔离不变量：DSH_HOME 不在 ~/.dsh，workspace 不在仓库目录，dsh 版本对齐 package.json
echo "DSH_HOME=$DSH_HOME"
echo "RDT_WORKSPACE=$RDT_WORKSPACE"
dsh --version

# 3. 执行后端装载用例（覆盖根行 + 10 个功能行）
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)

# 4. 启动隔离 GUI 并执行浏览器交互与前后端通信端到端用例
eval "$(bash .dsh/skills/real-device-test/scripts/gui-up.sh "$RDT_PROFILE")"
node .dsh/skills/real-device-test/scripts/browser-test.mjs

# 5. 停止本次测试启动的隔离 GUI 进程（通过记录的 PID，不影响用户进程）
bash .dsh/skills/real-device-test/scripts/gui-down.sh "$RDT_PROFILE"
```

预期结果：
- `run-test.mjs` 退出码 0，全部功能行（根行 + 10 行）在 loader 中为 `ACTIVE`。
- `browser-test.mjs` 退出码 0，全部前后端 HTTP 路由与核心前端交互（扫帚、重启确认、官方功能/压缩配置、Agent 优化、手机样式、文件能力增强编辑/选区/悬停提及/增删改查）通过，浏览器控制台零错误。
- 用户默认 `~/.dsh` 与本仓库 worktree 均无任何测试写入残留（`git status --porcelain` 干净）。

## 4. 宪章与 Spec 流程一致性核查

核对以下文件口径一致、无 `Tests are OPTIONAL` 或旧模拟 `ctx` 强制要求，且遵守单一归属：
- `.specify/constitution.md`（Version `3.0.0`，含原则 II、原则 IV 与 Governance 阶段测试门禁表）
- `.dsh/skills/speckit-tasks/SKILL.md` 与 `.specify/templates/tasks-template.md`（已删除 `Tests are OPTIONAL`，无复述宪章细则）
- `.dsh/skills/speckit-worktree-finish/SKILL.md`（交付门禁引用宪章）
- 其余 7 个 `speckit-*` 技能与 3 份模板保持与 `main` 一致的通用形态
- `AGENTS.md`、`docs/development.md`、`docs/i18n.md`、`docs/known-risks.md`
