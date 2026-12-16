# Implementation Plan: 简洁模式系统提示词缺陷修复

**Branch**: `fix/051-background-jobs-prompt` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/051-background-jobs-prompt/spec.md`

**Status**: Waived

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-16

- [P-001] Q: 后台任务行的可见性判定读取哪个宿主字段？ -> A: 读取 `AssembleContext.toolStep.declarations` 的工具名，命中 `job_output`、`job_list`、`job_kill` 任一即注入；缺少 `toolStep` 的旁路装配保持原文。依据：宿主 0.3.0-rc.2 已用 `toolStep` 取代旧 `toolSet` 字段。
- [P-002] Q: 是否保留规则文本、段名与替换位置？ -> A: 全部沿用 `JOB_WAIT_RULE`、`tool:jobs` 段名与宿主原位置，不新增段落。
- [P-003] Q: 退出码去重挂在哪一行？ -> A: 放在 `bash-instead-of-pwsh` 行，在宿主 `system-prompt/assemble` 瀑布上处理。
- [P-004] Q: 如何移除 `tool:bash` 的退出码说明？ -> A: 对替换生效的会话把 `tool:bash` 段的文本置空，保留 `tool:pwsh` 段原文；空文本用于撤回该段指令，同时保留段来源。
- [P-005] Q: 如何识别替换生效的会话？ -> A: 用装配上下文的 `agent` 与 `bash-instead-of-pwsh` 已生效替换状态表匹配；状态释放后自动恢复处理前行为。
- [P-006] Q: 替换行是否增加 `systemPrompt` 依赖？ -> A: 增加 `systemPrompt` 依赖，与 `job-background-wait` 行保持一致。
- [P-007] Q: 宿主段名或文案漂移如何处理？ -> A: 单元测试锁定 `tool:jobs`、`tool:bash`、`tool:pwsh` 契约；真机验证核对实际系统提示词，风险写入 `docs/known-risks.md`。
- [P-008] Q: 是否保留旧 `toolSet` 兼容分支？ -> A: 不保留。本包宿主版本锁定 `0.3.0-rc.2`，只按当前契约读取 `toolStep`，避免双路径分叉。
- [P-009] Q: PTC 根只把 `run_code` 放进 `toolStep.declarations` 时如何判定 job 工具可见？ -> A: 读取装配结果 `tools:sdk` 段的顶层属性声明，命中 `job_output`、`job_list`、`job_kill` 任一即注入；该段缺失或只在注释里提及时不注入。依据：宿主 PTC 注册表把 job 工具作为程序绑定写入该段，真机 PTC 会话确认。

## Review Record

- 2026-12-16 | Decision: Waived | Scope: current full document | Open items: none | Risks: 依赖宿主 0.3.0-rc.2 的 `toolStep`、`agent` 装配上下文与 `tool:jobs`、`tool:bash`、`tool:pwsh` 段纹理；Windows 被杀进程退出标记需真机核对。用户要求自行推进。
- 2026-12-16 | Decision: Waived | Scope: P-009 PTC SDK 绑定补充 | Open items: none | Risks: 依赖 PTC `tools:sdk` 段名与顶层属性声明格式。用户已授权自行推进。

## Summary

修复两处系统提示词缺陷。

1. `job-background-wait` 行仍按宿主已移除的 `toolSet` 判定可见工具，导致简洁模式等会话的系统提示词保留宿主 `tool:jobs` 原文，缺少 `## Background jobs` 规则。修复为按当前宿主 `AssembleContext.toolStep.declarations` 与 PTC `tools:sdk` 段绑定判定可见 job 工具，再把 `tool:jobs` 段文本替换为现有规则。
2. Windows 上 `bash-instead-of-pwsh` 替换生效时，会话同时收到 `tool:bash` 与 `tool:pwsh` 的退出码说明。修复为在该行的系统提示词瀑布中把 `tool:bash` 段文本置空，保留含 Windows 被杀进程规则的 `tool:pwsh` 段。

两处修复只改系统提示词段，不改工具定义、执行器、参数、结果与前端。

## Technical Context

**Language/Version**: TypeScript 6.0，Node ≥ 24.9，ESM

**Primary Dependencies**: 宿主 `@deepseek-ai/dsh-system-prompt`、`@deepseek-ai/dsh-tools`、`@deepseek-ai/dsh-agent` 与 `@deepseek-ai/dsh-tool-bash`、`@deepseek-ai/dsh-tool-pwsh` 的提示词契约；不新增依赖

**Storage**: N/A

**Testing**: vitest（`code` 项目）；`dist` 项目覆盖打包内容；真机验证用 `real-device-test` skill

**Target Platform**: DSH 0.3.0-rc.2 宿主；第二处修复只在 Windows 且替换行生效时触发

**Project Type**: 单包插件（宿主行 + 预设声明）

**Performance Goals**: 每个模型步对提示词段与工具声明各多一次线性扫描

**Constraints**: 只改提示词段文本；不改工具面、参数与执行语义；不进入状态路由与前端；规则文本与宿主原文保持引用关系

**Scale/Scope**: 2 个宿主行、1 个新增纯函数模块、2 个测试文件与 3 个文档文件

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 核对结果 |
| --- | --- |
| I. 宿主依赖版本 | PASS：不新增 `@deepseek-ai/*` 依赖，不触碰 `pnpm-workspace.yaml` |
| II. 测试同步 | PASS：更新 `tests/job-background-wait.test.ts` 与 `tests/bash-instead-of-pwsh.test.ts`，覆盖新宿主契约与瀑布降噪，并做真机验证 |
| III. 文档结构 | PASS：`docs/how-it-works.md` 写机制，`docs/known-risks.md` 写宿主契约风险，`CHANGELOG.md` 记录变更，不跨文档复述 |
| IV. 质量门禁 | PASS：实施后运行 `pnpm format && pnpm check` 与 `pnpm build` |
| V. 公开引用 | PASS：文档只引用仓库内路径与公开包名，无本机路径与私有 URL |

设计后复核：结论不变，无新增依赖与跨文档复述。

## Project Structure

### Documentation (this feature)

```text
specs/051-background-jobs-prompt/
├── plan.md              # 本文件
├── research.md          # 宿主契约与修复机制研究
├── data-model.md        # 装配输入、段落转换与状态
├── quickstart.md        # 单测、检查与真机验证步骤
├── checklists/
│   └── requirements.md  # 需求质量清单
├── spec.md
└── tasks.md             # /speckit-tasks 生成
```

### Source Code (repository root)

```text
src/
├── job-background-wait/
│   ├── index.ts         # 按 toolStep.declarations 与 PTC SDK 绑定判定可见 job 工具
│   └── rule.ts          # 不改：规则原文与段名
├── bash-instead-of-pwsh/
│   ├── index.ts         # 注册系统提示词瀑布监听，按生效会话置空 tool:bash 段
│   ├── prompt.ts        # 新增：纯函数置空 tool:bash 段文本
│   └── ...
└── ...

tests/
├── job-background-wait.test.ts   # 更新装配上下文样板与回归用例
└── bash-instead-of-pwsh.test.ts  # 新增瀑布与提示词段断言

docs/
├── how-it-works.md
└── known-risks.md

CHANGELOG.md
```

**Structure Decision**: 两处修复各自留在原宿主行目录内。`job-background-wait` 只改入口判定；`bash-instead-of-pwsh` 新增一个无状态纯函数模块处理段落置空，便于单测与入口解耦。

### Documentation updates

| 文件 | 改动 |
| --- | --- |
| `docs/how-it-works.md` | 更新后台任务行的注入条件（含 PTC SDK 绑定）；补充替换行置空 `tool:bash` 退出码段的机制 |
| `docs/known-risks.md` | 更新后台任务行对 `toolStep`、PTC SDK 段与段名的依赖；补充退出码去重对宿主段名与文案的依赖及 Windows 被杀进程标记风险 |
| `README.md` | 核对两节功能简介，保持用户视角，无行为范围变化时不扩写 |
| `CHANGELOG.md` | Unreleased 下新增两处系统提示词修复条目 |

## Phase 0 Research

见 [research.md](./research.md)：宿主装配契约、可见性判定来源、退出码段去重机制、监听接线、测试与文档策略。

## Phase 1 Design

- [data-model.md](./data-model.md)：装配上下文、段落转换、替换状态与判定条件。
- [quickstart.md](./quickstart.md)：单测、质量门禁与真机验证步骤。

## Complexity Tracking

无偏离宪章的复杂度项。
