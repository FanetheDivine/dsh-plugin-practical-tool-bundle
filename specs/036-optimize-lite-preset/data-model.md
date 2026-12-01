# Data Model: 简洁模式优化、工具 Schema 精简行与官方功能开关重构

## 1. 精简后的 `codex-behavior` 提示词段落

| 常量 | 段名 | 段序 | 语义 |
| --- | --- | --- | --- |
| `CONCISE_UPDATES` | `codex:concise-updates` | `100` | 日常小步直接行动不寒暄；多步或耗时操作前最多一句简短说明 |
| `EVIDENCE_AND_STOP_LOSS` | `codex:evidence-stop-loss` | `110` | 证据闭环硬规则（无本回合真实命令输出与退出码不得宣称修复或通过）+ 止损收敛（失败最多试 2 次、同错即停、达标即停、必要时单问、收尾三要点） |

- 不含 `{{...}}` 插值与模型名。
- 位于 `persona` 之后、工具规则之前。

## 2. 独立功能行 `slim-tool-schema`

### 行元数据

- 行 ID：`slim-tool-schema`
- 入口模块：`dsh-plugin-practical-tool-bundle/slim-tool-schema` → `dist/slim-tool-schema.mjs`
- 行资源：`rows/slim-tool-schema/icon.svg`、`rows/slim-tool-schema/locale/zh.json`、`rows/slim-tool-schema/locale/en.json`
- 根行状态路由 `ROW_IDS` / `RowName` 新增 `slimToolSchema: 'slim-tool-schema'`（纯后端行，无前端界面块）。

### Schema 裁剪模型

| 工具名 | 裁剪的参数字段（`parameters.properties` & `parameters.required`） | 顶层 `description` 处理 |
| --- | --- | --- |
| `bash` | `sandbox_permissions`、`justification` | 替换为精简核心规则文案（保留独立 shell、`workdir`、`$DSH_*`、长输出截断、先写 `description` 再写 `command`、删除/移动前核对绝对路径与 `${VAR:?}`；移除沙箱句） |
| `pwsh` | `sandbox_permissions`、`justification` | 替换为精简核心规则文案（保留独立 pwsh、`workdir`、Windows 路径与 `$env:NAME`、`$env:DSH_*`、长输出截断、强杀 `[exit code: 1]`、先写 `description` 再写 `command`、删除/移动前核对绝对路径、不改 `$HOME` 自动变量；移除沙箱句及 Windows 受限令牌与命名管道段） |
| `edit` | `sandbox_permissions`、`justification` | 保持原样 |
| `write` | `sandbox_permissions`、`justification` | 保持原样 |

### 作用域影子生命周期

- 监听 `agent/created` 并遍历 `ctx.agents.list()` 处理已存在会话。
- 若 `agentPresets.inspectCompositions(agent.ctx)` 包含非 native 执行器（如 `@deepseek-ai/dsh-tool-executor-ptc`），跳过该会话。
- 对目标会话，先清理本插件在该 `agent` 上已注册的影子句柄，再通过 `tools.get(toolName, agent)` 读取底层原始 `ToolDefinition`，若需要裁剪则在 `agent.ctx` 上注册影子定义（浅克隆定义对象，保留全部 `output`/`execute`/`presentCall`/`presentResult`/`isConcurrencySafe`/`finalizeContent`/`projectContent`/`timeoutMs`）。
- 监听 `tools/change`（通过 `syncing` 防重入锁避免自身注册引发递归），动态同步底层工具重注册（例如 `tool-bash` 随 `jobs` 变更）。
- 监听 `agent/disposed` 与插件 `ctx.effect` 卸载，逐一释放影子注册；释放后立即无损恢复底层原始定义。

## 3. 重构后的「官方功能开关」（`official-features`）

### 声明式宿主行清单（`src/official-features/catalog.ts`）

```ts
export const FEATURE_IDS = [
  'schedule',
  'plan',
  'present',
  'harnessDevContext',
  'mcpResources',
  'workspaceDependencies',
] as const;

export interface FeatureSpec {
  readonly id: FeatureId;
  /** 直接引入 DSH 的宿主行 id 列表。 */
  readonly hostRows: readonly string[];
  /** 是否在部分环境下由 bundle 以 `!!js` 条件停用（禁止恢复时写入 `disabled: false`）。 */
  readonly conditional?: boolean;
}
```

| `id` | `hostRows` | `conditional` |
| --- | --- | --- |
| `schedule` | `['schedule', 'ui-schedule']` | `false` |
| `plan` | `['ui-plan']` | `false` |
| `present` | `['deliverable-file-references']` | `false` |
| `harnessDevContext` | `['harness-dev-context']` | `false` |
| `mcpResources` | `['mcp-resources']` | `false` |
| `workspaceDependencies` | `['workspace-dependencies']` | `true` |

### 状态视图与路由载荷

```ts
export type ManagedRowStatus = 'active' | 'disabled' | 'conditional-off' | 'missing';

export interface ManagedRowState {
  readonly id: string;
  readonly status: ManagedRowStatus;
  /** 是否在当前 profile 的 cordis.patch.yml 中显式写了 disabled: true。 */
  readonly profileDisabled: boolean;
}

export interface FeatureState {
  readonly id: FeatureId;
  /** 存在至少一条 active 行时为 true。 */
  readonly on: boolean;
  /** 该项受管宿主行明细。 */
  readonly rows: readonly ManagedRowState[];
  /** 全部受管行均处于 conditional-off 或 missing 时为 true（当前环境默认未启用，不可切换）。 */
  readonly unavailable: boolean;
}
```

- `GET /api/dsh-practical-tools/official-features`：
  ```json
  {
    "ok": true,
    "features": [ ...FeatureState[] ],
    "disabledRows": ["harness-dev-context", "mcp-resources"],
    "writable": true,
    "busy": false
  }
  ```
- `POST /api/dsh-practical-tools/official-features`：
  - 请求体：`{ "id": FeatureId, "enabled": boolean }`
  - 响应体：
    - 成功：`{ "ok": true, "features": [...], "disabledRows": [...], "writable": true, "busy": false, "restartRequired": false }`
    - 失败：`{ "ok": false, "error": "invalid-request" | "unavailable" | "apply-failed", "message"?: string }`

### profile 写入状态机

1. 停用（`enabled = false`）：
   - 串行队列内，逐条调用 `pluginManager.setPluginEnabled(entryId, false)`，由宿主在锁内更新 `cordis.patch.yml` 并触发 HMR 重载。
2. 启用（`enabled = true`）：
   - 非条件行：逐条调用 `pluginManager.setPluginEnabled(entryId, true)`（`writePluginEnabled` 自动清除冗余 `{ id, disabled: true }`）。
   - 条件行（`conditional: true`）：不调用 `setPluginEnabled(entryId, true)`（避免写入 `disabled: false`）；改为在 `hmr.runExclusive` 下直接从 `profileContext.patchPath` 中删除该行纯 `disabled: true` 覆写条目并触发 `hmr.reconcileProfile()`，回归 bundle 原始 `!!js` 表达式。
3. 停用本行或卸载本包：不改写 `cordis.patch.yml`，保持用户持久化配置原样。
