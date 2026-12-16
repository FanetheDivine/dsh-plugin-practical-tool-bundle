# Research: 简洁模式系统提示词缺陷修复

**Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

## R1 后台任务规则缺失的根因

**Decision**: `job-background-wait` 从装配上下文的 `toolStep.declarations` 读取工具名判定可见性；PTC 根只声明 `run_code` 时，再读取装配结果 `tools:sdk` 段的顶层工具声明识别程序绑定。

**Rationale**:
- 宿主 `@deepseek-ai/dsh-system-prompt` 0.3.0-rc.2 的 `AssembleContext` 提供 `session`、`scope`、`signal`；`@deepseek-ai/dsh-agent` 增补 `agent`；`@deepseek-ai/dsh-tools` 增补 `toolStep?: ToolStep`。
- `ToolStep.declarations` 是该模型步声明给模型的工具定义列表，包含工具名 `name`，已反映作用域限制与工具隐藏。
- 宿主 PTC 根 `getAll()` 只返回 `run_code`；job 工具通过 `PtcToolRegistry.bindings()` 暴露为程序绑定，并在 `tools:sdk` 段按顶层属性声明。真机 PTC 会话的请求工具表只有 `run_code`，系统提示词包含 SDK 声明。
- 现有实现读取 `context.toolSet?.view(context.scope)`，该字段在当前宿主不存在，`hasJobTools` 恒返回 false，宿主 `tool:jobs` 原文保持不变。
- 宿主仍正常注册 `tool:jobs` 段，缺陷只在可见性判定，不需要新增段落。

**Alternatives considered**:
- 通过 `ctx.tools.get(name, scope)` 查询：需要额外声明 `tools` 依赖，当前模型的精确工具面由 `toolStep` 固定，PTC 根也只返回 `run_code`。
- 仅凭 `tool:jobs` 段存在判定：该段由 `dsh-tool-jobs` 直接注册，工具被作用域限制隐藏时仍会渲染，无法反映实际可见工具。
- 保留 `toolSet` 兼容分支：宿主版本已锁定 0.3.0-rc.2，双路径会让测试样板分叉。

## R2 后台任务段替换语义

**Decision**: 沿用 `JOB_WAIT_RULE` 文本、段名 `tool:jobs`、宿主原位置与段落数；缺少 `tool:jobs` 段或缺少 `toolStep` 时保持装配原样。

**Rationale**: 规格与 `039-job-background-wait` 已锁定单一说法与只替换宿主段的边界；宿主标题生成等旁路装配不带 `toolStep`，保持原文。

**Alternatives considered**: 新增独立段落会在宿主原文存在时产生两套说法；覆盖段名会改变排序位置。

## R3 Windows 退出码说明重复的根因

**Decision**: 在 `bash-instead-of-pwsh` 替换生效的会话中保留 `tool:pwsh` 段，把 `tool:bash` 段文本置空。

**Rationale**:
- 宿主 `@deepseek-ai/dsh-tool-bash` 注册 `tool:bash` 段，文本为 `Check the [exit code: N] marker on every bash result; investigate failures before moving on.`。
- 宿主 `@deepseek-ai/dsh-tool-pwsh` 注册 `tool:pwsh` 段，文本包含非零退出说明与 Windows 被杀进程按 `[exit code: 1]` 结算、无信号标记的说明。
- Windows 上 `preset-lite` 声明 `tool-pwsh`；`bash-instead-of-pwsh` 在会话作用域挂载宿主 `dsh-tool-bash` 后，两段同时进入系统提示词。
- 宿主 `@deepseek-ai/dsh-subprocess-local` 的 Windows 目标退出以 `exitCode` 与 `signal: null` 上报，`[killed by signal: X]` 只在信号非空时渲染；保留的 `tool:pwsh` 段与 Windows 实际返回一致。

**Alternatives considered**:
- 移除 `tool:pwsh` 段：丢失 Windows 被杀进程说明，且非替换会话仍需要宿主原文。
- 两段并存：模型收到两套重复指引。

## R4 退出码段去重机制

**Decision**: `bash-instead-of-pwsh` 在宿主 `system-prompt/assemble` 瀑布注册监听；`next()` 之后，若 `context.agent` 在已生效替换状态表中，把名为 `tool:bash` 的段落复制为 `text: ''`，其余字段、其他段落、`contexts` 与 `variables` 保持原样。

**Rationale**:
- 宿主 `dsh-agent` 的 `assembleContextFor(agent)` 把 `agent` 放入装配上下文；`bash-instead-of-pwsh` 已按 agent 维护生效替换状态表，可直接匹配，其他会话不受影响。
- 宿主 `dsh-system-prompt` 文档规定：返回空文本撤回该段指令，同时保留来源；省略段落会保留已提交的旧指令。空文本在首次装配与启停切换下都安全。
- `tool:bash` 段没有其他内容，只承载这一句退出码说明；`tool:pwsh` 段由宿主原样保留。
- 监听与替换状态表共用 `host.effect` 生命周期，停用本行或卸载插件时释放监听并清空状态；会话切回受限模式或销毁时状态被移除，后续装配恢复不处理。

**Alternatives considered**:
- 在会话作用域注册同名 `tool:bash` 段覆盖文本：依赖同名段注册顺序，且停用恢复时容易留下遮蔽痕迹。
- 直接改写宿主 `dsh-tool-bash` 模块：不在本包范围内，影响其他会话。
- 在工具描述中改文案：不改系统提示词，无法消除重复段。

## R5 接线点

**Decision**: 更新以下位置：

| 位置 | 内容 |
| --- | --- |
| `src/job-background-wait/index.ts` | 上下文接口改为读取 `toolStep.declarations` 与 `tools:sdk` 顶层工具声明，移除 `toolSet` 类型 |
| `src/bash-instead-of-pwsh/prompt.ts` | 新增纯函数：按段落名把 `tool:bash` 文本置空 |
| `src/bash-instead-of-pwsh/index.ts` | `inject` 增加 `systemPrompt`；注册并释放瀑布监听 |
| `tests/job-background-wait.test.ts` | 样板改为 `toolStep`，补缺 `toolStep` 回归用例 |
| `tests/bash-instead-of-pwsh.test.ts` | 补瀑布置空、非替换会话、会话切换与卸载恢复用例 |

**Rationale**: 两处修复分别归属原宿主行，不新增行、子路径或前端入口；`prompt.ts` 纯函数便于单测。

## R6 测试策略

**Decision**: 单元测试用现有 `makeCtx` 与宿主模拟对象直接驱动瀑布监听。

**Rationale**:
- `job-background-wait` 的断言覆盖声明工具名匹配、PTC SDK 顶层工具声明识别、SDK 注释不误判、缺少 `toolStep`、缺少段落、停用回退与幂等。
- `bash-instead-of-pwsh` 的断言覆盖生效会话置空 `tool:bash`、保留 `tool:pwsh`、非替换会话原样、受限模式切换恢复与卸载释放监听。
- 真实 Windows 宿主请求体只能由真机验证覆盖，重点核对简洁模式、标准模式、PTC 与极简模式的实际系统提示词。

## R7 文档与风险

**Decision**: 更新 `docs/how-it-works.md`、`docs/known-risks.md` 与 `CHANGELOG.md`；`README.md` 仅核对现有功能简介，范围不变时不扩写。

**Rationale**: `docs/` 归属机制与风险，`CHANGELOG.md` 记录分支变更，`README.md` 只保留用户视角功能简介。
