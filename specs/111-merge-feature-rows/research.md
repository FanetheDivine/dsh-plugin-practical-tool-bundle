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
- `src/index.ts`、`src/row-status.ts` 与 `src/client/status.ts` 组成根行状态分发链路：
  - 根行暴露 `GET /api/dsh-practical-tools/status`，前端按需拉取各 `client.*.js` 分包并在对应状态变为 `false` 时释放 fiber。
  - 合并后「体验优化」与「小工具」内的子开关同时控制对应前端界面块的装卸，状态路由需要反映行激活状态与各子开关的有效启用状态。
- `package.json` 的 `exports`、`tsdown.config.ts` 的 `HOST_ENTRIES` 与 `CLIENT_CHUNKS`、`rows/<subpath>/locale/{zh,en}.json` 与 `rows/<subpath>/icon.svg` 需要与 `cordis.patch.yml` 声明的子路径严格一致，并由 `tests/package-pack.test.ts` 与 `tests/dist-freshness.test.ts` 回归校验。
- `docs/i18n.md` 规定：
  - 每个功能行在 `rows/<subpath>/locale/{zh,en}.json` 提供一致的 `meta.title` 与 `meta.description`，在 `rows/<subpath>/icon.svg` 提供 36×36 `viewBox`、`role="img"` 与英文 `<title>` 的 SVG 图标。
  - 用户可见文案禁止出现破折号与中英文括号补充解释，英文标题与界面文字采用 sentence case。
- `.specify/constitution.md` 原则 II 要求：
  - 仅针对插件自身行为、打包与依赖版本编写纯 Node 单元测试。
  - 禁止编写断言静态文案、`README.md`、CSS 源码字面值或历史已删功能名的测试。
  - 涉及前端 UI、DOM、宿主装载与通信的变更必须执行隔离实机测试。
- `.dsh/skills/real-device-test/scripts/run-test.mjs`、`.dsh/skills/real-device-test/scripts/browser-test.mjs` 与 `.dsh/skills/real-device-test/references/cases.md` 记录了实机断言的行清单、状态字段与配置面板校验，需要同步更新。

## Technical Decisions

*待 `/speckit-plan` Phase 0 补充。*
