# Data Model: change_workdir 工具与配置调整

**Feature**: `feat/076-change-workdir-tool` | **Date**: 2026-12-18

## 1. `agent-tools` 行配置 (`AgentToolsConfig` / `AgentToolsConfigDraft`)

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `slimToolSchema` | `boolean` | `true` | 移除 `bash`、`pwsh`、`edit`、`write` 的沙箱提权参数 |
| `jobBackgroundWait` | `boolean` | `true` | 后台任务等待规范与 `job_output` 影子 |
| `bashInsteadOfPwsh` | `boolean` | `true` | Windows 完全权限下替换 `pwsh` 为 Git Bash |
| `changeWorkdir` | `boolean` | `true` | 注入 `change_workdir` 工具并移除 `bash`/`pwsh` 的 `workdir` 参数与描述引导 |
| `bashPath` | `string \| undefined` | `undefined` | 可选本机 Git Bash 路径 |

- `resolveAgentToolsConfig` 对 `changeWorkdir` 沿用与其他布尔开关一致的规则：仅显式 `false` 关闭，缺省或非法值回落 `true`。
- 前端草稿 `agentToolsDraftFromConfig` 与差异操作 `agentToolsConfigOps` 同步包含 `changeWorkdir`。

## 2. `change_workdir` 工具输入与输出实体

### 输入 (`ChangeWorkdirArgs`)

| 字段 | 类型 | 必填 | 解析规则 |
| --- | --- | --- | --- |
| `path` | `string \| undefined` | 否 | 省略、`undefined`、`''`、空白字符串、`'/'`（含重复 `/`）、`'.'`、`'./'` 均解析为工作区根目录；其余非 NUL 字符串以工作区根目录为基准解析，并强制校验真实规范路径包含于工作区根目录内 |

### 输出 (`ChangeWorkdirResult`)

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `cwd` | `string` | 是 | 变更后的当前工作目录规范绝对路径 |
| `workspace` | `string` | 是 | 会话工作区根目录（`session.header.cwd ?? defaultDirectory`）规范绝对路径 |

## 3. 会话工具影子与可逆补丁状态

### 能力裁剪意愿表（按宿主 `agents` 实例隔离）

- 每个 `agents` 实例在协调器中记录当前活跃的能力标志：`slimToolSchema: boolean`、`changeWorkdir: boolean`。
- 任一能力挂载或卸载时触发所有活跃 Agent 的合并影子同步：
  - 目标工具 `['edit', 'write']`：仅在 `slimToolSchema` 开启且非自定义执行器（非 PTC）时裁剪 `['sandbox_permissions', 'justification']`。
  - 目标工具 `['bash', 'pwsh']`：
    - 合并待移除参数集合：`slimToolSchema`（非自定义执行器时）贡献 `['sandbox_permissions', 'justification']`；`changeWorkdir`（含原生与 PTC）贡献 `['workdir']`。
    - 当 `changeWorkdir` 开启时，同步清理 `description` 中的 `workdir` 引导语句，并包装 `execute` 与 `presentCall` 剥离入参中的 `workdir`。
- **分发模式**：
  - 若目标工具来自继承层（未在 `agent.ctx` 自有层注册）：先释放旧影子，再通过 `agent.ctx.tools.register(combinedShadow)` 注册合并影子。
  - 若目标工具由 `agent.ctx` 自有层拥有（如 `bashInsteadOfPwsh` 挂载的 `bash`）：记录原始 `{ description, parameters, execute, presentCall }` 到 `WeakMap`，原地应用/还原 `changeWorkdir` 补丁，释放时精确恢复。

## 4. `official-features` 行状态裁剪

- `official-features` 配置不再包含 `worktree` 块，仅保留 `compaction: { thresholdRatio, retainRatio }`。
- 路由集合收敛为 `OFFICIAL_FEATURES_PATH` 与 `COMPACTION_CONFIG_PATH` 两项，移除 `WORKTREE_CONFIG_PATH`。
- 前端配置面板 `OfficialFeaturesPanel` 仅渲染 `CompactionConfigSection` 与 `FeaturesBody` 两个区块。
