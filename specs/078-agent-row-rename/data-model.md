# Data Model: 重命名 Agent 优化功能行

## 标识映射

| 类别 | 旧值 | 新值 |
| --- | --- | --- |
| 行 id | `agent-tools` | `agent-optimization` |
| 行 name 后缀 | `dsh-plugin-practical-tool-bundle/agent-tools` | `dsh-plugin-practical-tool-bundle/agent-optimization` |
| 包导出子路径 | `./agent-tools`、`./agent-tools/locale/*.json`、`./agent-tools/icon` | `./agent-optimization`、`./agent-optimization/locale/*.json`、`./agent-optimization/icon` |
| 行元数据目录 | `rows/agent-tools/` | `rows/agent-optimization/` |
| 宿主入口与产物 | `src/agent-tools.ts`、`dist/agent-tools.mjs`、`dist/agent-tools.d.ts` | `src/agent-optimization.ts`、`dist/agent-optimization.mjs`、`dist/agent-optimization.d.ts` |
| 客户端分包 | `client.agent-tools.js`、`src/client/agent-tools.tsx` | `client.agent-optimization.js`、`src/client/agent-optimization.tsx` |
| 探针路由 | `/api/dsh-practical-tools/agent-tools/probe` | `/api/dsh-practical-tools/agent-optimization/probe` |
| 状态键 | `agentTools` | `agentOptimization` |
| 前端字典前缀 | `agentTools.*` | `agentOptimization.*` |
| 配置面板属性 | `data-agent-tools-config` | `data-agent-optimization-config` |
| 中文标题 | `优化Agent工具` | `Agent优化` |
| 英文标题 | `Agent tool optimizations` | `Agent optimizations` |

## 符号映射

| 旧符号 | 新符号 |
| --- | --- |
| `AGENT_TOOLS_PROBE_PATH` | `AGENT_OPTIMIZATION_PROBE_PATH` |
| `AgentToolsConfig` | `AgentOptimizationConfig` |
| `ResolvedAgentToolsConfig` | `ResolvedAgentOptimizationConfig` |
| `AgentToolsFeatureSet` | `AgentOptimizationFeatureSet` |
| `AgentToolsProbeHost` | `AgentOptimizationProbeHost` |
| `AgentToolsConfigDraft`、`AgentToolsConfigOp`、`AgentToolsConfigPanel` | `AgentOptimization*` |
| `applyAgentTools`、`resolveAgentToolsConfig`、`handleAgentToolsProbeRequest`、`installAgentTools` | `applyAgentOptimization` 等 |
| `agentToolsDraftFromConfig`、`agentToolsConfigOps`、`recordAgentToolsProbe` | `agentOptimization*` |

## 不变量

- 行能力、配置字段名与默认值保持不变。
- 子路径、目录名、行 id 与行 name 后缀保持一致。
- 历史规格与归档变更记录保留旧标识。
