# Research: 重命名 Agent 优化功能行

## 发现

- 行标识旧值 `agent-tools` 出现在配置清单、包导出、构建入口、客户端分包、探针路由、行状态键、源码模块、测试、技术文档与实机测试驱动中。
- 状态键旧值 `agentTools` 出现在 `src/rows.ts`、`src/row-status.ts`、`src/client/status.ts`、客户端字典键前缀与测试中。
- 旧标题「优化Agent工具」与 `Agent tool optimizations` 出现在行元数据、图标 `<title>`、源码注释、README 章节标题与技术文档小节标题中。
- `specs/` 历史目录与 `changelogs/` 归档属于历史记录，不在改名范围。
- `package.json` 的 `files` 包含整个 `rows`，目录改名无需调整该字段。

## 决策

- **行标识**：统一改为 `agent-optimization`，与 `perf-optimization` 命名风格一致。
- **状态键与前端键**：统一改为 `agentOptimization`，客户端字典键前缀改为 `agentOptimization.*`，保持行名贯穿配置、路由、状态与字典。
- **源码符号**：`AgentTools*`、`AGENT_TOOLS_*`、`agentTools*` 等符号统一改为 `AgentOptimization*`、`AGENT_OPTIMIZATION_*`、`agentOptimization*`。
- **文件与目录**：`rows/agent-tools/`、`src/agent-tools.ts`、`src/agent-tools/`、`src/client/agent-tools.tsx` 与三份同名测试改为 `agent-optimization` 命名。
- **路由与产物**：探针路由改为 `/api/dsh-practical-tools/agent-optimization/probe`；构建产物改为 `dist/agent-optimization.mjs`、`dist/client.agent-optimization.js`；配置面板根元素属性改为 `data-agent-optimization-config`。
- **标题**：中文 `Agent优化`，英文 `Agent optimizations`；README 章节标题同步为「Agent优化」，技术文档标题中「优化Agent工具」同步为「Agent优化」。
- **历史记录**：`specs/` 与 `changelogs/` 保持原样。

## 备选方案

- 仅改 `cordis.patch.yml` 行 id 与 zh 标题：会导致导出子路径、路由、状态键与文档仍使用旧标识，与用户选择的全量统一改名冲突。
- 保留状态键 `agentTools`：会在行名前缀上留下旧名，增加理解成本。
