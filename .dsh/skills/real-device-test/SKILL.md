---
name: real-device-test
description: 在完全隔离的同版本真实 DSH 宿主上端到端测试本插件，验证前端交互、宿主装载与对话链路时使用。
---

# real-device-test

单元测试（`pnpm test:code`）仅验证插件纯函数的输入输出与边界。前端 UI 展示、用户交互、宿主装载、前后端 HTTP 通信与真实对话链路均由本 skill 在完全隔离的真实 DSH 中加载当前插件验证。

## 四项硬性隔离约束（不可协商）

1. **采用与插件依赖同版本的 `@deepseek-ai/dsh`**：自动从仓库 `package.json` 锁定的 `@deepseek-ai/dsh-*` 解析目标版本，并在隔离临时缓存目录独立安装，绝不复用或修改本机全局 `dsh`。
2. **不得影响用户电脑内的 DSH**：强制使用独立临时 `DSH_HOME`，严禁读写用户 `~/.dsh` 及其配置与数据目录。
3. **建立专用测试 profile 与专用测试 workspace**：每次实机测试在隔离运行目录下创建独立 profile 与预置样本文件的 `test-workspace`。
4. **严禁将本项目仓库（含 worktree）作为测试工作区**：`setup-env.sh`、`register-workspace.mjs`、`run-test.mjs` 与 `browser-test.mjs` 均强制校验工作区路径不与仓库或主仓库重叠，违背即拒绝执行。

## 四类验证内容

| 类别 | 验证内容 |
| --- | --- |
| A 宿主装载 | 四重隔离不变量、版本对齐、根行与功能行激活、状态路由、探针读取、已安装 dist 与仓库一致 |
| B 后端路由 | 清理会话、重启 info、官方功能、压缩参数配置、已移除路由 404 |
| C 前端交互 | 侧栏按钮、悬停样式、侧栏无渐变与过渡、悬停 `@` 与原生右键引用、控制台零报错 |
| D 宿主漂移 | 宿主接口或行为与插件假设不一致 |
| E 探针与配置 | 真实会话工具写入压力、完全权限 Git Bash 挂载与释放、Agent优化配置面板实时开关、性能优化启停卸载恢复 |

用例随功能变化。推导方法与报告结构见 [cases.md](references/cases.md)。

全程只读插件代码。发现缺陷写入报告，另开分支修复。

## 阶段 0：准备

1. 在仓库运行 `pnpm format && pnpm run full-check`，确保 `dist/` 新鲜且源码与产物检查全通。
2. 确认本机已安装 Chrome（Playwright 使用 `channel: 'chrome'`）。

## 阶段 1：搭建完全隔离环境

```sh
eval "$(.dsh/skills/real-device-test/scripts/setup-env.sh --export)"
```

脚本依次完成：

1. 校验四重隔离路径不变量（`DSH_HOME` 与宿主缓存不与 `~/.dsh` 重叠，`test-workspace` 不与仓库或主仓库重叠）。
2. 解析 `package.json` 锁定的 `@deepseek-ai/dsh-*` 确切版本，在临时缓存目录（默认 `<tmpdir>/dsh-rdt-host/dsh-<版本>`）独立安装同版本 `@deepseek-ai/dsh`，安装日志写入 `install.log`。
3. 检查 `dist/index.mjs` 存在。
4. 在独立 `DSH_HOME` 下创建专用隔离 profile。
5. 以链接方式安装当前插件仓库，启用 HMR 监听仓库 `dist` 并加载 mock provider，不写根行 `config`。
6. 创建预置 `README.md`、`src/sample.ts` 与 `notes/hello.txt` 的专用 `test-workspace` 并注册到该隔离 profile。

## 阶段 2：后端用例（A）

```sh
(cd "$RDT_PROFILE_DIR" && node run-test.mjs)
```

| 用例 | 断言 |
| --- | --- |
| A1 隔离装载 | 四重隔离不变量与宿主版本对齐，根行与全部功能行在 loader 中启用且入口模块名正确 |
| A2 产物一致 | 已安装版本与 `dist/index.mjs` 哈希和仓库一致 |
| A3 已删除的行不在 loader | 已删除的行（含 `mobile-touch-ui`）不出现在 loader 条目中 |

结果写入 `$RDT_PROFILE_DIR/results.json`，全通退出码为 0。

## 阶段 3：启动隔离 GUI 并执行浏览器用例（A、B、C、E）

```sh
eval "$(.dsh/skills/real-device-test/scripts/gui-up.sh)"
node .dsh/skills/real-device-test/scripts/browser-test.mjs
```

| 用例 | 操作 | 断言 |
| --- | --- | --- |
| A3 状态路由 | 页面内 `fetch('/api/dsh-practical-tools/status')` | 返回合并行与子能力全部 12 项布尔值且均为 `true` |
| A4 探针读取 | `GET /api/dsh-practical-tools/agent-optimization/probe` | `available:true`，活跃监听、事件、批次与功能计数齐全，错误为 0 |
| C1 侧栏按钮 | 查看侧栏底部 | 存在 `button[aria-label="清理会话"]` 与 `button[aria-label="重启 DSH"]` |
| C2 悬停一致 | 分别悬停两个按钮 | 背景 alpha 均为 12%，静止时为透明 |
| C3 侧栏无渐变 | 桌面端展开/收起左右侧栏及 390px 抽屉 | 存在 `#dsh-perf-optimization-style`、无 `data-dsh-mobile-css`；`wide` `animationName === 'none'`，主框架/抽屉/遮罩/右侧停靠 `transitionDuration === '0s'` |
| C5 文件悬停 @ | 悬停 `README.md` 并点击名称右侧 `@` 热区 | `::after` 显示 `@`，热区变绿，点击追加引用且保持选区 |
| C6 文件夹 @ | 点击 `src` 文件夹行 `@` 热区 | 插入文件夹引用，展开状态不变 |
| C7 原生右键 | 文件行右键选择「添加到对话」 | 保留选区与光标，只出现一项原生菜单 |
| C8 搜索与预览树 | 搜索树、预览旁文件树悬停 `@` 并点击 | 两处均插入引用，当前标签不变 |
| E1 探针与压力 | 新建会话、发送 mock 消息，重置后执行 100 轮压力 | 影子计数增长；压力单批刷新，四项能力各同步 1 次，`toolsChangeEvents >= 200`，`suppressedEvents > 0`，错误 0 |
| E2 权限切换 | 切到完全权限发送并等待挂载，再切回工作区内修改 | 探针挂载与卸载计数增长；请求包含 `change_workdir`；完全权限只含 `bash` 且无 `workdir`，切回后只含 `pwsh` 且无 `workdir` |
| E3 配置面板 | 打开Agent优化配置，关闭再开启精简工具 Schema 并保存 | 四个开关与路径输入；活跃监听数变化后恢复，profile 持久化 |
| E4 体验优化配置 | 打开「体验优化」配置面板，关闭再开启「禁止过渡动画」并保存 | 6 个开关均存在且默认开启；关闭后动画样式即时卸载且同行其余开关不受影响；重新开启后恢复并截图留存 |
| E6 小工具配置 | 打开「小工具」配置面板，关闭再开启「重启按钮」并保存 | 2 个开关均存在且默认开启；关闭后重启按钮即时消失且 `/restart/info` 返回 404；重新开启后恢复并截图留存 |
| E5 行顺序与图标 | 读取插件明细页功能行顺序与全部图标 | 按「简洁模式、Agent 优化、体验优化、小工具、官方插件配置」顺序展示，5 行图标均加载成功且互不重复并截图留存 |
| E7 拓展 Turn Fork | 发送触发报错结束的 mock 消息并在「体验优化」开关「非正常结束 Turn 允许 Fork」 | 报错 Turn 尾部 Fork 按钮正常可用、不增删位置、关闭后恢复原生禁用态、开启后点击可分叉打开子会话并截图留存 |
| C4 控制台零报错 | 全程收集 `console.error` 与 `pageerror` | 报错条数为 0 |
| B1–B8 路由用例 | 页面内同源请求各功能与已移除路由 | 清理会话校验、重启 info、已移除 `/mobile.css` 返回 404、官方功能、压缩配置与 `/worktree-config` 404 均符合契约 |

结果写入 `$RDT_PROFILE_DIR/browser-results.json` 与 `$RDT_PROFILE_DIR/report.md`，截图写入 `$RDT_PROFILE_DIR/shots/`。

## 阶段 4：停止隔离 GUI 并清理

```sh
.dsh/skills/real-device-test/scripts/gui-down.sh --clean
```

- `gui-down.sh` 按 `$RDT_PROFILE_DIR/gui.pid` 精确停止本次测试 GUI 进程树并清理 `gui.pid`。
- 传入 `--clean` 时，停止进程后校验隔离不变量并删除 `$RDT_RUN_ROOT`；如需先核对报告与截图，可先不带 `--clean` 停止 GUI，再执行 `gui-down.sh --clean`。

## 迭代与排障

- 实例运行期间修改插件代码后执行 `pnpm build`（或保持 `pnpm dev`），HMR 自动替换插件，无需重装或重启。
- 常见宿主漂移与排障方法见 [pitfalls.md](references/pitfalls.md)。

## 环境变量

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `DSH_HOME` | 由 `setup-env.sh --export` 设置 | 独立临时 DSH 数据目录 |
| `RDT_HOST_CACHE` | `<tmpdir>/dsh-rdt-host` | 隔离同版本 `@deepseek-ai/dsh` 安装缓存目录 |
| `RDT_RUN_ROOT` | `<tmpdir>/dsh-rdt-runs/<profile>` | 本轮隔离运行根目录（含 `dsh-home` 与 `test-workspace`） |
| `RDT_REPO` | 由 `setup-env.sh --export` 设置 | 插件仓库绝对路径 |
| `RDT_PRIMARY_REPO` | 由 `setup-env.sh --export` 自动推导 | worktree 场景下的主仓库路径，纳入隔离校验 |
| `RDT_WORKSPACE` | `<RDT_RUN_ROOT>/test-workspace` | 独立隔离测试工作区路径 |
| `RDT_PROFILE` | `rdt-<时间戳>` | 隔离 profile 名 |
| `RDT_PROFILE_DIR` | `<DSH_HOME>/profiles/<profile>` | 隔离 profile 目录 |
| `RDT_DSH_PKG` | 隔离宿主 `package.json` | 隔离 `@deepseek-ai/dsh` 入口路径 |
| `RDT_GUI_PORT` | `0`（自动分配空闲端口） | 期望 GUI 端口；被占用时自动改由系统分配 |
| `RDT_GUI_WAIT` | `90` | 等待 GUI 启动的秒数 |
| `RDT_GUI_URL` | 由 `gui-up.sh` 导出 | 带 token 的隔离 GUI 地址 |
| `RDT_GUI_PID` | 由 `gui-up.sh` 导出 | 隔离 GUI 真实进程号 |
| `DSH_PRACTICAL_TOOLS_PROBE` | `1`（由 `gui-up.sh` 默认注入） | 开放探针 `reset`/`stress` 写操作，用于 E1 压测 |
| `RDT_SHOTS` | `<RDT_PROFILE_DIR>/shots` | 截图目录 |
| `RDT_HEADLESS` | 无头 | 设为 `0` 时显示浏览器 |
| `RDT_KEEPALIVE` | 无 | 设为 `1` 时 `run-test.mjs` 结束后保留运行时 |
