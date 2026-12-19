---
name: real-device-test
description: 在完全隔离的同版本真实 DSH 宿主上端到端测试本插件，验证前端交互与前后端通信行为时使用。
---

# real-device-test

单元测试（`pnpm test:code`）仅验证插件纯函数的输入输出与边界。全部前端 UI 展示、用户交互、宿主装载与前后端 HTTP 通信均由本 skill 在真实 DSH 中加载当前插件验证。

## 四项硬性隔离约束（不可协商）

1. **采用与插件依赖同版本的 `@deepseek-ai/dsh`**：自动从仓库 `package.json` 锁定的 `@deepseek-ai/dsh-*` 解析目标版本，并在隔离临时缓存目录独立安装，绝不复用或修改本机全局 `dsh`。
2. **不得影响用户电脑内的 DSH**：强制使用独立临时 `DSH_HOME`，绝不读写用户 `~/.dsh` 及其配置与数据目录。
3. **建立专用测试 profile 与专用测试 workspace**：每次实机测试在隔离运行目录下创建独立 profile 与预置样本文件的 `test-workspace`。
4. **严禁将本项目仓库（含 worktree）作为测试工作区**：`setup-env.sh`、`register-workspace.mjs`、`run-test.mjs` 与 `browser-test.mjs` 均会硬校验工作区路径不与仓库重叠，违背即拒绝执行。

## 四类验证内容

| 类别 | 验证内容 |
| --- | --- |
| A 宿主装载 | 隔离环境不变量、版本对齐、根行与十行激活、状态路由、探针快照、已安装 dist 与仓库一致 |
| B 前后端通信 | 清理会话、重启 info、手机样式表、官方功能、压缩参数配置、侧栏文件读写与 `/ops/*` 增删改查路由 |
| C 前端交互 | 侧栏按钮悬停与弹层/确认框交互、手机宽度放大、文件树悬停 `@` 提及、原生右键、搜索树与预览旁文件树、配置面板切换、控制台零报错 |
| D 宿主漂移 | 宿主接口或行为与插件假设不一致 |

用例随功能变化，推导与完整用例表见 [cases.md](references/cases.md)。

## 阶段 0：准备

1. 在仓库运行 `pnpm format && pnpm run full-check`，确保 `dist/` 新鲜且源码/产物检查全通。
2. 确认本机已安装 Chrome（Playwright 使用 `channel: 'chrome'`）。

## 阶段 1：搭建完全隔离环境

```sh
eval "$(bash .dsh/skills/real-device-test/scripts/setup-env.sh --export "$(pwd)" "rdt-$(date +%Y%m%d-%H%M%S)")"
```

脚本依次完成：

1. 校验隔离路径不变量（`DSH_HOME` 不与 `~/.dsh` 重叠，`test-workspace` 不与仓库重叠）。
2. 读取 `package.json` 锁定的 `@deepseek-ai/dsh-*` 确切版本，在隔离临时缓存目录（默认 `<tmpdir>/dsh-rdt-host/dsh-<版本>`）准备同版本 `@deepseek-ai/dsh`。
3. 检查 `dist/index.mjs` 存在。
4. 在独立 `DSH_HOME` 下创建专用隔离 profile。
5. 以链接方式安装当前插件仓库，启用 HMR 监听仓库 `dist` 并加载 mock provider。
6. 创建预置样本文件的专用 `test-workspace` 并注册到该隔离 profile。

## 阶段 2：后端装载用例（A）

```sh
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)
```

校验版本对齐、隔离不变量、根行与十行（含 `perf-optimization`）激活、产物哈希一致以及已删除旧行不存在。结果写入 `$RDT_PROFILE_DIR/results.json`，全通退出码为 0。

## 阶段 3：启动隔离 GUI 并执行浏览器与前后端通信用例（B、C、E）

```sh
eval "$(bash .dsh/skills/real-device-test/scripts/gui-up.sh "$RDT_PROFILE")"
node .dsh/skills/real-device-test/scripts/browser-test.mjs
```

- `gui-up.sh` 校验 `DSH_HOME` 隔离性、以空闲端口启动隔离 GUI 并将进程号记录到 `$RDT_PROFILE_DIR/gui.pid`。
- `browser-test.mjs` 在仓库目录运行（复用仓库 `playwright`），结果写入 `$RDT_PROFILE_DIR/browser-results.json` 与 `report.md`，截图写入 `$RDT_PROFILE_DIR/shots/`。

## 阶段 4：停止隔离 GUI 进程

```sh
bash .dsh/skills/real-device-test/scripts/gui-down.sh "$RDT_PROFILE"
```

仅根据 `$RDT_PROFILE_DIR/gui.pid` 停止本次测试启动的进程，绝不影响本机其他进程。需要彻底移除本次隔离现场时可清理 `$RDT_RUN_ROOT`。

## 环境变量

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `RDT_HOST_CACHE` | `<tmpdir>/dsh-rdt-host` | 同版本独立 `@deepseek-ai/dsh` 缓存目录 |
| `RDT_RUN_ROOT` | `<tmpdir>/dsh-rdt-runs/<profile>` | 本次隔离运行根目录（含 `dsh-home` 与 `test-workspace`） |
| `RDT_GUI_PORT` | `0`（自动分配空闲端口） | 期望 GUI 端口 |
| `RDT_GUI_WAIT` | `90` | 等待 GUI 启动秒数 |
| `RDT_HEADLESS` | 无头 | 设为 `0` 显示浏览器 |
| `RDT_KEEPALIVE` | 无 | 设为 `1` 时 `run-test.mjs` 结束后保持运行时 |
