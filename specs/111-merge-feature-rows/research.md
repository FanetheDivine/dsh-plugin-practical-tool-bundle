# Research: 合并功能行并调整行顺序

## Repository Findings

- `cordis.patch.yml` 的 `- insert:` 数组决定 DSH Plugins 页展开后的功能行展示顺序。当前声明 1 行根行与 9 行功能行：`official-features`、`agent-optimization`、`sidebar-file-tools`、`preset-lite`、`perf-optimization`、`claude-skills`、`reasoning-reset`、`restart-button`、`session-sweeper`。
- `src/agent-optimization/index.ts` 与 `src/client/agent-optimization.tsx` 是本仓库多开关合并行的既定范式：
  - 后端导出 `@deepseek-ai/schemastery` 的 `Config` schema，布尔选项均标记 `.default(true).volatile()`。
  - `apply(ctx, config)` 解包宿主 `Volatile` 引用，按开关把各能力挂载为独立子插件 fiber，并监听 `loader/volatile-update` 串行热切换。
  - 前端在 `plugins.row.config` 槽位注册 `${PLUGIN_NAME}#<rowId>` 配置面板，使用宿主 `props.form` 与 `@deepseek-ai/dsh-client-ui-primitives` 的 `Switch` 与 `Button`，通过 `form.mutate` 提交差异写入。
- 待合并入「体验优化」的四个功能模块位于：
  - `src/sidebar-file-tools/index.ts` 与 `src/client/sidebar-file-tools/index.tsx`：后端注册文件读写与文件操作 HTTP 路由及 Windows 终端 UTF-8 桥接，前端挂载文件栏编辑器、右键菜单、悬停引用、文本引用、目录浏览与 Shell 卡片快捷键增强。
  - `src/perf-optimization/index.ts` 与 `src/client/perf-optimization.ts`：包含两项独立前端优化。一是向 `<head>` 注入 `<style id="dsh-perf-optimization-style">` 关闭侧栏过渡与渐显动画，二是通过 `sidebarRightTabs` 为 `terminal` 标签页写入 `keepMounted: true` 保持终端连接。
  - `src/claude-skills/index.ts`：依赖 `skills` 服务，向宿主注册 `.claude/skills` 技能 provider 并监听 `fs/observed`。
  - `src/reasoning-reset/index.ts`：依赖 `sessions` 服务，注册消息投影并监听 `agent/request-finish` 与 `agent/status`。
- 待合并入「小工具」的两个功能模块位于：
  - `src/restart/index.ts` 与 `src/client/restart.tsx`：后端注册 `GET /restart/info` 与 `POST /restart`，前端在 `sidebar.footer.action` 槽位挂载重启按钮与确认弹窗。
  - `src/sweeper/index.ts` 与 `src/client/sweeper.tsx`：后端注册 `POST /sweep`，前端在 `sidebar.footer.action` 槽位挂载清理会话按钮与面板。
- `@deepseek-ai/cordis-plugin-loader` 的 `Entry` 在运行中同时持有 `entry.fiber.effectiveConfig`（volatile-only 热更新时由 `_commitVolatile` 原地刷新 `Volatile` 引用）与 `entry.options.config`（持久化原始配置）。
- `package.json` 的 `exports`、`tsdown.config.ts` 的 `HOST_ENTRIES` 与 `CLIENT_CHUNKS`、`rows/<subpath>/locale/{zh,en}.json` 与 `rows/<subpath>/icon.svg` 由 `tests/package-pack.test.ts` 与 `tests/dist-freshness.test.ts` 自动派生校验。
- `docs/i18n.md` 规定每个功能行在 `rows/<subpath>/locale/{zh,en}.json` 提供一致的 `meta.title` 与 `meta.description`，在 `rows/<subpath>/icon.svg` 提供 36×36 `viewBox`、`role="img"` 与英文 `<title>` 的 SVG 图标；英文使用 sentence case，文案不含破折号或括号补充解释。
- `.dsh/skills/real-device-test/scripts/run-test.mjs`、`.dsh/skills/real-device-test/scripts/browser-test.mjs` 与 `.dsh/skills/real-device-test/references/cases.md` 记录了实机断言的行清单、状态字段与配置面板校验。

## Technical Decisions

### Decision 1: 根行状态路由读取合并行子开关状态的方式

- **Decision**: 在 `src/row-status.ts` 中扩展 `LoaderEntryLike` 支持可选的 `fiber.effectiveConfig` 与 `options.config`，优先读取 `entry.fiber.effectiveConfig`（解包宿主 `Volatile` `.get()`），缺失时回退 `entry.options.config`，缺省或非法布尔值按默认 `true` 解析。
- **Rationale**: Cordis `_commitVolatile` 原地更新 `fiber.effectiveConfig` 内的 `Volatile` 引用，并在候选配置非法时保留原运行值。直接从 `loader.entries()` 读取完全纯函数化，无需跨入口共享全局状态，也与纯 Node 单元测试兼容。
- **Alternatives considered**: 通过 `globalThis` 上的 `WeakMap` 在根行与功能行之间同步状态。该方案引入隐式全局可变状态，且在单测中需要额外清理。

### Decision 2: 「体验优化」与「小工具」后端装配与服务注入边界

- **Decision**:
  - `src/experience-optimization/index.ts` 与 `src/widgets/index.ts` 顶层均不声明硬 `inject`，由各能力子插件各自声明所需服务（`claudeSkills` 声明 `['skills']`，`reasoningReset` 声明 `['sessions']`，`sidebarFileTools`/`restart`/`sweeper` 内部调用 `ctx.inject(...)`）。
  - 两个新行均遵循 `src/agent-optimization/index.ts` 的串行 `enqueue()` + `loader/volatile-update` + `ctx.effect` 释放模型，确保单个开关切换仅重建对应子插件 fiber。
  - `keepTerminalMounted` 与 `disableTransitions` 仅涉及前端能力，后端仅在 `Config` schema 与 `resolveExperienceOptimizationConfig` 中声明与校验，不挂载空后端子插件。
- **Rationale**: 顶层无硬 `inject` 确保行始终立即可进入 `ACTIVE`，即便某个宿主可选服务尚未就绪也不会阻塞配置面板或其余无依赖子能力的运行。
- **Alternatives considered**: 在顶层统一声明 `inject = ['skills', 'sessions', 'connection']`。该方案会导致任一服务缺失时整行无法激活，破坏弱耦合设计。

### Decision 3: 「性能优化」两项前端能力的拆分与分包策略

- **Decision**: 保留单一轻量分包 `client.perf-optimization.js`（入口 `src/client/perf-optimization.ts`），导出两个独立挂载器 `installDisableTransitions` 与 `installKeepTerminalMounted`。在 `src/client/status.ts` 中分别以 `disableTransitions` 与 `keepTerminalMounted` 两个 `ChunkKey` 调度独立 Cordis fiber。
- **Rationale**: 源码体量仅 ~4 KB，合在一个按需分包中避免两个开关均开启时多发一次 HTTP 分包请求；同时两个独立 fiber 保证任一开关关闭时精准移除对应 `<style>` 或还原 `terminal` 标签页描述符，互不干扰。
- **Alternatives considered**: 拆分为 `client.disable-transitions.js` 与 `client.keep-terminal-mounted.js` 两个极小分包。额外增加构建配置与网络请求，无明显体积收益。

### Decision 4: 保存配置后的前端即时状态同步

- **Decision**: 在 `src/client/status.ts` 监听 `window` 上的自定义事件 `dsh-practical-tools:refresh-status`（常量 `ROW_STATUS_REFRESH_EVENT`），在「体验优化」「小工具」与「Agent 优化」配置面板 `form.mutate` 返回 `true` 时通过 `window.dispatchEvent(new Event(ROW_STATUS_REFRESH_EVENT))` 立即触发一次状态轮询。
- **Rationale**: 避免用户在配置页点击保存后等待最多 10 秒轮询周期才看到侧栏按钮或动画样式生效，同时不增加常驻长连接或新 HTTP 路由。
- **Alternatives considered**: 缩短 `WATCH_INTERVAL` 轮询周期。会增加闲置时的无意义网络轮询开销。

### Decision 5: 旧独立行清理与目录组织

- **Decision**:
  - 移除 `cordis.patch.yml`、`package.json` `exports`、`tsdown.config.ts` `HOST_ENTRIES` 中的 6 个旧独立行与 `rows/{sidebar-file-tools,perf-optimization,claude-skills,reasoning-reset,restart,sweeper}/` 目录。
  - 删除冗余的空壳宿主入口 `src/perf-optimization/index.ts`。
  - 保留 `src/sidebar-file-tools/`、`src/claude-skills/`、`src/reasoning-reset/`、`src/restart/`、`src/sweeper/` 作为领域能力子模块，由 `src/experience-optimization.ts`（委托 `src/experience-optimization/index.ts`）与 `src/widgets.ts`（委托 `src/widgets/index.ts`）统一装配。
  - 新增 `rows/experience-optimization/` 与 `rows/widgets/` 元数据及互不重复的 36×36 SVG 图标，新增前端配置面板分包 `client.experience-optimization.js` 与 `client.widgets.js`。
- **Rationale**: 与 `agent-optimization` 合并既有 4 个子模块时的仓库组织完全一致，避免不必要的大规模目录搬迁与导入路径震荡，同时保证发布包只暴露目标 5 个功能行。
- **Alternatives considered**: 保留旧导出作为兼容垫片。违背合并清理目标，并在宿主或打包检查中制造陈旧冗余入口。
