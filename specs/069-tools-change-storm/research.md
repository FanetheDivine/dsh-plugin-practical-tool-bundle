# Research: 合并优化 Agent 工具行并消除工具变更事件风暴

**Feature Branch**: `fix/069-tools-change-storm` | **Date**: 2026-12-18

## 1. 宿主 `tools/change` 同步语义

- **事实**（核对自本地 `@deepseek-ai/dsh@0.3.0-rc.2`）：
  - `dsh-scope/src/store.ts` 的 `ScopedLayers.effect` 在注册与释放时同步调用 `onChange`。
  - `dsh-tools/src/index.ts` 的 `notifyChange` 调用 `ctx.emit('tools/change')`；`tools.register()`、其释放函数与 `tools.restrict()` 均走该路径。
  - `cordis/src/events.ts` 的 `emit` 同步遍历全部监听者，监听者返回的 Promise 不阻塞其他监听者。
- **Decision**：协调器仅在三个能力自己的 `tools/change` 监听层做同步合批与自写入屏蔽；宿主事件照常同步发出，其他宿主监听者语义不变。
- **Rationale**：不能跳过宿主事件，否则宿主自身工具可见性更新会失效；三个能力把外部事件推迟到微任务刷新，并把自身 `register`、释放与 `restrict` 写入包在屏蔽区间内。
- **Alternatives Considered**：
  - 仅靠各能力 `syncing` 锁：只能挡住自身同步栈内的重入，挡不住其他能力的影子写入触发重同步。
  - 改写宿主 `ctx.emit` 或工具服务：侵入宿主内部且影响其他插件。

## 2. 合并后行结构与配置

- **事实**（核对自仓库 `cordis.patch.yml`、`src/rows.ts`、`src/client/status.ts`、`tsdown.config.ts`、`package.json`）：
  - 宿主按 `cordis.patch.yml` 的 `name` 导入行入口；行 id 与 `package.json` 子路径、`rows/<子路径>` 元数据目录、`tsdown` 入口与客户端状态键对应。
  - 宿主 `cordis` 通过插件导出的 `Config` schema 解析配置并应用默认值；`dsh-settings` 将入口 `Config` schema 投影为配置命名空间，`plugins.row.config` 槽位组件通过 `props.form` 获得宿主配置值快照与 `mutate` 操作。
  - 现有配置面板使用 `PluginConfigViewProps`、DSH 原生 `Switch`/`Input`/`Button` 与 `--dsw-*` 令牌。
- **Decision**：
  - 新行入口 `src/agent-tools.ts` → `dist/agent-tools.mjs`，行 id 与导出子路径为 `agent-tools`，行元数据目录 `rows/agent-tools/`。
  - `Config` 使用 `@deepseek-ai/schemastery` `z.object`：`slimToolSchema`、`jobBackgroundWait`、`bashInsteadOfPwsh` 为 `z.boolean().default(true)`，`bashPath` 为可选 `z.string()`。
  - `apply(ctx, config)` 规范化为显式布尔值与可选路径，按选项调用三个能力的入口；停用选项不注册对应监听与影子。
  - 客户端配置面板由 `plugins.row.config` 槽位注册，使用 `props.form` 显示加载、不可用、只读与可写状态，三个开关与一个路径输入共享一次保存，调用 `form.mutate(ops, revision)` 写入 profile；宿主热重载新行使配置生效。
  - 客户端新增 `client.agent-tools.js` 按需分包，由行状态 `agentTools` 控制装卸，与现有六个界面块一致。
- **Rationale**：复用宿主现有配置表单、schema 默认值与热重载能力，避免自建 HTTP 路由与重复配置解析；行状态与客户端分包保持现有扩展模式。
- **Alternatives Considered**：
  - 仅通过 `cordis.patch.yml` 配置：无法满足 Plugins 页三个开关的交互要求。
  - 沿用 `sidebar-file-tools` 自定义 HTTP 配置路由：需要主机路由、前端轮询与额外错误码映射，宿主配置表单已覆盖保存与修订冲突语义。

## 3. 协调器设计与隔离

- **Decision**：`src/tool-change-coordinator.ts` 导出 `subscribeToolsChange(host, listener)` 与 `suppressToolsChange(host, action)`；状态以宿主 `agents` 服务对象为键保存在模块级 `WeakMap`。
- **Rationale**：
  - 三个能力由同一行装配并共享同一 `agents` 服务实例，可共享订阅集合、待刷新标记与屏蔽深度；不同测试宿主各自持有独立 `agents` 对象而互不串扰。
  - 每个订阅保留自己的 `host.on` 释放函数，单行热重载或选项切换时释放对应监听，不影响其他订阅。
  - 屏蔽区间只覆盖同步写入调用栈；`syncAgent*` 的释放、读取、注册整体在屏蔽内执行，`mountSwap` 的插件挂载、`restrict` 与释放同样包裹。
- **Alternatives Considered**：
  - 以全局单例共享：多宿主进程或并行测试会互相屏蔽事件。
  - 仅按行上下文共享：同一行内三个能力可共享，但源码入口测试直接调用能力模块时无法保持一致；以 `agents` 服务为键同时覆盖两者。

## 4. 影响清单

- **包与构建**：`package.json` 移除 `./bash-instead-of-pwsh`、`./slim-tool-schema`、`./job-background-wait` 导出及对应元数据导出，新增 `./agent-tools` 与 `./agent-tools/locale/*.json`、`./agent-tools/icon`；`tsdown.config.ts` 主机入口与 `CLIENT_CHUNKS` 同步替换。
- **行状态**：`src/rows.ts` 与 `src/row-status.ts` 将 `slimToolSchema` 替换为 `agentTools`；客户端状态分包新增 `agentTools`。
- **文档与元数据**：README 合并三节为「优化Agent工具」无序列表；`rows/agent-tools/locale/{zh,en}.json` 提供标题与描述；`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md` 同步新行、协调机制、行数与分包数。
- **测试清单**：新增协调器、合并行、配置面板测试；更新 slim/job 事件触发测试为微任务刷新，更新 bash 行为测试、元数据、打包、产物新鲜度、客户端分包与实机测试行清单。
