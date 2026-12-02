# Research: 统一后台任务等待规范

**Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)

## R1 替换宿主提示段的机制

**Decision**: 本行在宿主层注册 `system-prompt/assemble` 瀑布监听，在 `next()` 返回的装配结果中替换宿主段。

**Rationale**:
- 宿主 `assemble()` 先合并全局层与作用域层，再以 `scopeTarget(this, scope)` 派发瀑布；`dsh-scope` 中未打标签的监听者被全量放行，因此在宿主行注册的监听者能看到每一个 session 的装配。
- 预设自带的 `tool:jobs` 段注册在 agent 作用域。同名段由作用域层遮蔽全局层，宿主无法用同名全局段覆盖它。
- 预设声明里逐条注入只能覆盖已知预设，用户自建预设与自定义执行器预设会漏掉。

**Alternatives considered**:
- 全局同名段 `tool:jobs`：被预设作用域遮蔽，形同未注册。
- 改写每个预设的 `plugins`：要求预设 id 已知，且用户自建预设无法覆盖。
- `system-prompt/context()` 注入动态上下文：落在 user-role 快照，不替换系统提示词段。

## R2 替换后保留宿主段名

**Decision**: 沿用段名 `tool:jobs`，只替换 `text`。

**Rationale**: 装配结果的段落按 `order` 排序，`AssembledSection` 不含 order，保留名字即可保持原位置；保留名字也让宿主后续对齐同一段。替换后的会话中该段计数为 1。

**Alternatives considered**: 改名为 `bundle:job-background-wait`，需要另算段序，且宿主原文一旦同现就是两段。

## R3 可见性判定

**Decision**: 用装配上下文的 `toolSet.view(context.scope)` 判断三个 job 工具是否任一可见，判据是 `job_output`、`job_list`、`job_kill` 里存在任意一个。

**Rationale**:
- `@deepseek-ai/dsh-tools` 把 `toolSet?: ResolvedToolSet` 声明进 `AssembleContext`；`ResolvedToolSet.view(scope)` 返回该步被采纳的注册，已应用工具限制，因此天然覆盖预设工具集与自定义执行器预设。
- 宿主只在真实模型步的装配里带 `toolSet`，标题生成等旁路装配不带。
- 三个工具由同一个宿主插件注册；只在工具限制拆分它们时才出现部分可见，与规格的边缘情形保持一致。

**Alternatives considered**:
- `ctx.tools.get(name, scope, toolSet)`：等价，但需要额外声明 `tools` 依赖。
- 读取 `agentPresets.inspectCompositions`：那是按模块名猜执行器，`slim-tool-schema` 只能用它排除 PTC；本次要正面判定可见工具，用 `toolSet` 更准。

## R4 完整提示词预设

**Decision**: 不额外处理；`complete` 段在瀑布之后被恢复为唯一段落，本行的修改自然被丢弃。

**Rationale**: 宿主 `assemble()` 在瀑布返回后执行 `sections: [completeSection]`。`minimal` 预设因此保持原样，与规格 FR-010 一致。

## R5 行接线点

**Decision**: 新增行 `job-background-wait`，按现有行逐一接线：

| 位置 | 内容 |
| --- | --- |
| `src/job-background-wait/index.ts` | 行入口：`name`、`inject`、`apply` |
| `src/job-background-wait/rule.ts` | 规则英文原文与测试用常量 |
| `cordis.patch.yml` | insert 列表新增一行，默认启用 |
| `package.json` | `exports["./job-background-wait"]` 指向 `dist/job-background-wait.mjs` |
| `tsdown.config.ts` | host 入口表新增一项 |
| `rows/job-background-wait/{icon.svg,locale/en.json,locale/zh.json}` | 插件管理器行元数据 |
| `src/rows.ts` | 不改：本行不进状态路由 |

**Rationale**: 与 `slim-tool-schema` 等宿主行同构；`rows` 目录已在 `files` 与打包测试覆盖范围内。

## R6 测试策略

**Decision**: 单元测试用 `tests/helpers.ts` 的 `makeCtx` 加一个假系统提示词服务，直接驱动瀑布监听；打包测试补充新入口与新行资源。

**Rationale**:
- 现成测试只覆盖注册形状（`codex-behavior.test.ts`），本行的核心是替换结果，必须让监听真正跑一遍装配。
- 规格中的真机项（预设无关性、通知后取回）只能由真实宿主验证。

## R7 规则文本

**Decision**: 英文、5 条、约 90 词，逐句给出一条可执行动作。

```markdown
## Background jobs

- When the next step depends on a slow command, start it with `run_in_background: true` and end the turn. Put no narration between the start and the turn end.
- Wait for the in-session completion notice. A `sleep` or a repeated `job_output`/`job_list` read costs a step and returns nothing new.
- Read the result with `job_output` after its notice, then continue the task.
- While a job runs, keep working on steps that do not depend on its result.
- Before the final answer, collect every still-relevant job with `job_output`; `job_kill` jobs that stopped mattering.
```

**Rationale**: 宿主原文把「继续做独立的事」写在最前，与「停止输出」冲突；本次文本把停止输出写成首要动作，并显式允许并行处理无关工作，抵消冲突。

**Alternatives considered**: 保留宿主原文并追加一段，会话里会出现两种指引；纯否定式清单（「不要 sleep」）在提示词里不如给出替代动作稳定。