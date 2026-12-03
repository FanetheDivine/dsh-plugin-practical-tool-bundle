# Implementation Plan: 不区分预设用 bash 替换 pwsh 工具

**Branch**: `feat/038-pwsh-bash-swap` | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/038-pwsh-bash-swap/spec.md`

**Status**: Waived

**Note**: 用户批准规格并要求直接实现、实机测试与自行合并 PR；plan 逐项审查与 tasks 门禁按委托豁免，风险记录在 Review Record。

## Open Decisions

None.

## Clarifications

### Session 2026-12-02

- [P-001] Q: 替换在哪个作用域完成？ -> A: 会话作用域。预设注册表拒绝重复 id 且不提供改写接口，`pwsh` 由预设声明，只能按会话可见工具在 `agent.ctx` 内替换。
- [P-002] Q: 用什么提供 `bash` 工具？ -> A: 在会话作用域内挂载隔离的 `shell` 领域：dsh-bash-native 执行器（本包依赖）+ 宿主 `@deepseek-ai/dsh-tool-bash`；再用 `tools.restrict({ deny: ['pwsh'] })` 隐藏预设的 `pwsh`。
- [P-003] Q: 宿主 `tool-bash` 模块如何解析？ -> A: 以运行中的宿主安装为锚点（`DSH_INSTALL_DIR` + `createRequire`），失败时回退裸 `import()`；两者都失败只告警，不阻断会话。
- [P-004] Q: 生效时点？ -> A: `agent/created`（宿主串行 await，早于首次工具解析与提示词装配）；本行启用时清扫已存在会话；`tools/change` 重同步。`agent/pre-step` 在工具解析之后，晚一步，不采用。
- [P-012] Q: 怎么读会话可见工具？ -> A: `tools.get(name, agent)` 收 Agent 作为作用域键（宿主 `createScope(loopCtx, this)` 把 Agent 本身用作键）；不带作用域键只能看到全局层。
- [P-005] Q: 引擎判定？ -> A: 本行启用时用现有打包引擎探针判定一次；不可用则完全不替换并告警，修复后需重启宿主。
- [P-006] Q: 提示词如何不描述 `pwsh`？ -> A: 工具清单由作用域内定义生成，`pwsh` 被隐藏后不再出现；`tool-bash` 与执行器的环境说明段注册在会话作用域。预设的 `tool:pwsh` 段只讲退出码，不点名 pwsh，保留。
- [P-007] Q: 简洁模式如何改？ -> A: `preset-lite` 只把声明清单原样交给 `agentPresets.register`；删除组合、探针与执行器子路径，声明与标准模式同样带 `tool-bash`/`tool-pwsh` 平台条件。
- [P-008] Q: 行标识与产物？ -> A: 行 id `bash-instead-of-pwsh`，入口 `src/bash-instead-of-pwsh/index.ts`，`rows/bash-instead-of-pwsh/` 提供 locale 与图标；不进状态路由与前端。
- [P-009] Q: 测试策略？ -> A: 单元测试用 `tests/helpers.ts` 的模拟 ctx 覆盖平台/引擎/挂载/回退/热卸载；包内容与元数据测试回归导出；Windows 真机端到端。
- [P-010] Q: 文档口径？ -> A: README、docs、locale、包描述、CHANGELOG 同步，且不陈述功能行数量。
- [P-011] Q: 替换后的描述与提示词？ -> A: 挂载 `tool-bash` 后把该会话 `bash` 定义的顶层描述改写为自带文本，写明 Git Bash 与路径注意事项；执行器配置 `promptSection: false`，系统提示词不出现 shell 环境说明段。

## Review Record

- [2026-12-02] | Decision: Waived | Scope: current full document | Open items: none | Risks: 依赖宿主 `agent/created` 串行语义、`tools.restrict` 对祖先层工具的隐藏、以及与 `tool-bash` 同层的同名注册；任一契约变化只降级为告警；移除 `lite-bash-executor` 属破坏性变更

## Summary

新增宿主功能行 `bash-instead-of-pwsh`：Windows 且打包引擎校验通过时，为每个可见 `pwsh` 的会话挂载隔离 `shell` 领域（bash-native 执行器 + 宿主 `tool-bash`），并隐藏 `pwsh`，使会话工具面只有 `bash`。非 Windows、引擎不可用、挂载失败的会话保持原样。简洁模式删除自带的引擎探测与 shell 组组合，声明与标准模式一致，由本行统一替换。

## Technical Context

**Language/Version**: TypeScript 6，Node >=24.9，ESM

**Primary Dependencies**: dsh-bash-native 0.3.8（运行时）；宿主 `@deepseek-ai/dsh-tool-bash`（运行中安装解析，不新增依赖声明）

**Storage**: 无新增持久化

**Testing**: vitest 单元测试 + `real-device-test` Windows 端到端

**Target Platform**: Windows 10/11 x64；其它平台不介入

**Project Type**: DSH 插件包（host 插件入口 + 预设声明 + Web 前端）

**Performance Goals**: 每个会话挂载两个子插件，目标 < 300 ms；`agent/created` 监听只在该会话串行等待

**Constraints**: 引擎不可用或挂载失败时保持 `pwsh`；失败不得阻断会话创建；不新增 `@deepseek-ai/*` 依赖；工具描述使用简洁模式文本

**Scale/Scope**: 一个宿主行、一个内部执行器桥接模块、简洁模式简化、约 6 个源码文件

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 结果 | 说明 |
| --- | --- | --- |
| I 宿主依赖版本 | PASS | 不新增 `@deepseek-ai/*` 依赖；`tool-bash` 运行时从宿主安装解析 |
| II 测试同步 | PASS | 新增 `tests/bash-instead-of-pwsh.test.ts`，更新简洁模式、元数据、包内容与真机测试 |
| III 文档结构 | PASS | README 功能简介、docs 机制与风险、locale 与行元数据、CHANGELOG 分支条目 |
| IV 质量门禁 | PASS | 合并前运行 `pnpm format && pnpm check && pnpm build` |
| V 公开引用 | PASS | 文档、代码与 spec 只用包名、仓库内路径与占位符 |

**Post-design re-check**: PASS。

## Project Structure

### Documentation (this feature)

```text
specs/038-pwsh-bash-swap/
├── plan.md
├── research.md
├── spec.md
├── tasks.md
└── checklists/requirements.md
```

### Source Code

```text
src/bash-instead-of-pwsh/
├── index.ts        # 行入口：平台/引擎判定、会话装配、热重同步
├── compose.ts      # 纯函数：会话是否需要替换、隐藏名单
├── host-tool.ts    # 宿主 tool-bash 模块解析与挂载
└── probe.ts        # 打包引擎探针（由 lite-preset 迁入）

src/lite-preset/index.ts   # 只注册声明清单
cordis.patch.yml           # 新行 + 精简后的 preset-lite
rows/bash-instead-of-pwsh/ # locale 与图标
```

## Complexity Tracking

| 偏离 | 理由 |
| --- | --- |
| 跳过 plan 逐项审查与 tasks 门禁 | 用户要求直接实现、实机测试并合并 PR |
| 在会话作用域挂载宿主插件 | 预设注册表不可改写；只有会话作用域能同时提供 `bash` 并隐藏 `pwsh` |