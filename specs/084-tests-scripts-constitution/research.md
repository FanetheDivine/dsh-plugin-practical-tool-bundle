# Research: 迁移插件模板测试体系、隔离实机脚本、轮询脚本与宪章 v3.0.0

## External References

| Source | URL / Location | Summary |
| --- | --- | --- |
| `dsh-plugin-template` commit `3658e9f` | `https://github.com/FanetheDivine/dsh-plugin-template/commit/3658e9f5f3fa4f02db4c8a37c81cd9f241cdea93` | 重构测试体系为纯函数 I/O 与单一事实源发布防线、新增克制输出轮询脚本、强制实机四重隔离并新增 `gui-down.sh`、升级宪章至 v3.0.0 |

## Repository Findings

### 1. 构建产物与 `package.json` `exports` 现状核查

- `tsdown.config.ts` 当前定义了 13 个宿主 ESM 入口（`index`、`sweeper`、`reasoning-reset`、`claude-skills`、`restart`、`mobile`、`official-features`、`codex-behavior`、`lite-send-message`、`lite-preset`、`agent-optimization`、`sidebar-file-tools`、`perf-optimization`）与 23 个浏览器产物（`client.js` + 22 个 `client.*.js` 按需分包）。
- `tsconfig.build.json` 设置 `rootDir: "src"`、`outDir: "dist"`，因此：
  - `src/<name>.ts`（`index`、`lite-preset`、`agent-optimization`）生成 `dist/<name>.d.ts`。
  - `src/<name>/index.ts`（其余 10 个宿主入口及 `src/client/index.ts`）生成 `dist/<name>/index.d.ts`。
- 实测 `package.json` `exports` 中 `./sweeper`、`./reasoning-reset`、`./claude-skills`、`./restart`、`./mobile`、`./official-features`、`./codex-behavior`、`./lite-send-message`、`./sidebar-file-tools`、`./perf-optimization` 共 10 个子路径的 `types` 字段错写为 `./dist/<name>.d.ts`，真实产物路径为 `./dist/<name>/index.d.ts`。
- `tests/support/dist-freshness.ts` 与 `tests/package-pack.test.ts` 当前手写重复清单且仅列出部分产物，导致上述 `exports` 错位未被检出。

### 2. 现有测试套件审计结果（对照宪章 v3.0.0 原则 II）

| 类别 | 文件 | 问题与处置 |
| --- | --- | --- |
| 整文件删除（7 个） | `tests/gui-up.test.ts`、`tests/sync-main.test.ts`、`tests/worktree-extension.test.ts`、`tests/release-archive.test.mjs`、`tests/metadata.test.ts`、`tests/client-bundle.test.ts`、`tests/client-mobile.test.ts` | 非插件 shell/发版脚本测试、静态元数据与标点测试、`node:vm` 模拟执行 `dist/client*.js`、纯假 `document`/`window` 注入测试 |
| 测试设施精简（2 个） | `tests/helpers.ts`、`tests/support/primitives.ts` | 删除 `makeClientCtx`、`makeMessage`、`textBlock` 与前端客户端桩类型；`primitives.ts` 删除 JSX 假组件桩，仅保留纯类型重导出 |
| 发布防线重构（5 个） | `tests/support/dist-freshness.ts`、`tests/dist-freshness.test.ts`、`tests/package-pack.test.ts`、`tests/pack-report.test.ts`、`tests/dependency-versions.test.ts` | 接入 `tsdown.config.ts` 导出的 `HOST_ENTRIES` / `CLIENT_BUNDLE_FILES` 与 `package.json` `exports` 单一事实源；移除 `dist/client.js` 字符串断言；`dependency-versions.test.ts` 改用 `yaml` 解析 `pnpm-workspace.yaml` |
| 前端纯函数剥离重构（12 个） | `tests/client-agent-optimization.test.ts`、`tests/client-compaction-config.test.ts`、`tests/client-official-features.test.ts`、`tests/client-restart.test.ts`、`tests/client-sweeper.test.ts`、`tests/client-perf-optimization.test.ts`、`tests/client-status.test.ts`、`tests/client-selection-info.test.ts`、`tests/client-path-bar-edit.test.ts`、`tests/client-sidebar-hover-mention.test.ts`、`tests/client-sidebar-text-quote.test.ts`、`tests/client-sidebar-file-tools.test.ts`、`tests/client-sidebar-file-ops.test.ts` | 清除全部 `renderToStaticMarkup`、`makeClientCtx`、假 `document`/`MutationObserver`/`createRoot` 桩、CSS 源码字面值断言、静态字典与 `README.md` 断言；`client-status.test.ts` 改为显式 DI（`RowWatchEnv`）+ 异步栅栏；`client-sidebar-file-tools.test.ts` 防抖改用 `vi.useFakeTimers()` |
| 后端确定性与规范清理（4 个） | `tests/bash-instead-of-pwsh-probe.test.ts`、`tests/bash-instead-of-pwsh.test.ts`、`tests/official-features-queue.test.ts`、`tests/sidebar-file-ops-host.test.ts`、`tests/codex-behavior.test.ts` | 移除宿主机 Git Bash 探测与 `runIf(win32)` 跳过；替换 `setTimeout` 为异步栅栏；修复 `sidebar-file-ops-host.test.ts` 条件跳过软链接断言；`codex-behavior.test.ts` 移除提示词原文与自指常量相等断言 |

### 3. 实机测试脚本（`.dsh/skills/real-device-test/`）现状核查

- `setup-env.sh`、`register-workspace.mjs`、`gui-up.sh`、`mock-provider.mjs`、`run-test.mjs` 与 `browser-test.mjs` 当前存在读写用户 `~/.dsh`、回退全局 `dsh`、将本项目仓库本身注册为工作区、依赖 Windows 专属 `netstat` 与缺少 `gui-down.sh` 的问题。
- 本项目 `browser-test.mjs` 的 C5–C8 用例在文件树查找 `README.md` 与 `src` 目录；在隔离 `setup-env.sh` 创建的独立 `test-workspace` 中预置 `README.md`、`src/sample.ts` 与 `notes/hello.txt` 后，全部既有浏览器用例（A3–A4、B1–B8、C1–C8、E1–E3）与新增控制台/页面零报错断言均可完全在隔离工作区完成。

### 4. 宪章、轮询脚本与发版脚本现状

- `.specify/scripts/` 缺少 `wait-pr-checks.sh`、`wait-pr-merge.sh`、`wait-ci-run.sh`，`speckit-worktree-finish` 与 `release` 仍调用 `gh pr checks --watch`、`gh run watch` 与内联循环。
- `package.json` 的 `release` 脚本仍将 `pnpm format` 写在 `pnpm check` 之后且未运行 `full-check`。
- `.specify/constitution.md` 为 `2.5.0`，需保留项目特有原则 I（`cordis` 子包与 `pnpm peers check`）、原则 III（`locale/`、`rows/` 元数据同步）与原则 VI（前端 UI 风格），并合入 v3.0.0 的原则 II、IV、VII 与 Governance 阶段门禁表。

## Phase 0 Technical Decisions

- **Decision 1: `tsdown.config.ts` 单一事实源与 `package.json` `exports` 修复**
  - 导出 `HOST_ENTRIES`（13 个入口）与 `CLIENT_BUNDLE_FILES`（`['client.js', ...CLIENT_CHUNKS.map((c) => c.fileName)]`，共 23 个浏览器产物）。
  - 同步修正 `package.json` `exports` 中 10 个子路径的 `types` 字段为 `./dist/<name>/index.d.ts`。
  - `tests/support/dist-freshness.ts` 派生 `expectedBuildProducts(root)`，供 `dist-freshness.test.ts` 与 `package-pack.test.ts` 共用。

- **Decision 2: `startRowWatch` 显式环境 DI**
  - 为 `src/client/status.ts` 的 `startRowWatch(ctx, env?)` 提供可选 `RowWatchEnv` 参数（默认委托全局 `document`/`window`/`setInterval`/`clearInterval`/`fetch`），使 `tests/client-status.test.ts` 在纯 Node 环境下以显式 DI、假时钟与异步栅栏测试竞态取消与装卸状态转换，完全消除全局 DOM 桩与 `setTimeout` 延时。

- **Decision 3: `browser-test.mjs` 隔离样本工作区与控制台/页面零报错**
  - `setup-env.sh` 在 `$WORKSPACE_U` 中预置 `README.md`、`src/sample.ts` 与 `notes/hello.txt`，保证 C5–C8 用例在不接触仓库目录的前提下正常验证文件 `@` 引用、文件夹 `@` 引用、右键菜单、搜索树与预览旁文件树。
  - `browser-test.mjs` 强制校验 `DSH_HOME`、`RDT_WORKSPACE` 与 `RDT_REPO` 四重隔离不变量，同时采集 `console.error` 与 `pageerror`。
