# Implementation Plan: change_workdir 工具、bash/pwsh workdir 移除与 Worktree 配置清理

**Branch**: `feat/076-change-workdir-tool` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/076-change-workdir-tool/spec.md`

**Status**: Approved

## Open Decisions

（无未决事项）

## Clarifications

### Session 2026-12-18

- 所有功能与实现边界已在 `spec.md` 中经 `D-001`～`D-007` 与 `I-001`～`I-002` 全部澄清确认；架构设计（工具影子协调、`WeakMap` 可逆原地补丁、`ctx.fs` 真实路径包含校验与 Worktree 配置清理）完全由 `spec.md` 与仓库现有结构确定，无额外待确认实现决策。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 多能力共存时 `bash`/`pwsh` 合并影子与 `bashInsteadOfPwsh` 原地补丁需保证热启停精准还原

## Summary

在 `agent-tools`（「优化Agent工具」）行中新增默认开启的 `changeWorkdir` 能力：通过宿主 `ctx.tools.register()` 注入名为 `change_workdir` 的工具（自动覆盖 `standard`、`ptc`、`cordis`、`lite`、`minimal` 与自定义预设），按会话初始工作区根目录宽松解析子路径（`undefined`/`''`/空白/`'/'`/`'.'`/`'./'` 回到根目录，其余尝试解析为工作区子目录并经规范真实路径校验不得越界），调用宿主 `ctx.workingDirectory.set()` 持久化切换并返回 `{ cwd, workspace }`；同时在 `changeWorkdir` 开启时从会话可见的 `bash` 与 `pwsh`（含原生、PTC 与 `bashInsteadOfPwsh` 挂载的 Git Bash）移除 `workdir` 参数与描述引导。另一方面，从 `official-features`（「官方插件配置」）中彻底移除「Worktree 配置」的服务、路由、默认配置与前端区块，并同步更新元数据、字典、文档与测试。

## Technical Context

**Language/Version**: TypeScript（Node.js >= 24.9.0，ESM）

**Primary Dependencies**: `@deepseek-ai/cordis`、`@deepseek-ai/schemastery`、`react`、`@deepseek-ai/dsh-client-ui-primitives`、`@deepseek-ai/dsh-client-ui-slots`、`@deepseek-ai/dsh-client-ui-plugin-manager`；运行时对接宿主 `tools`、`agents`、`workingDirectory`、`fs`、`systemPrompt` 服务

**Storage**: 会话目录状态由宿主 `@deepseek-ai/dsh-working-directory` 持久化到会话日志 `workspace-root/change` 事件；行开关配置由宿主 profile `cordis.patch.yml` 管理

**Testing**: Vitest（`code` 源码测试项目 + `dist` 产物测试项目），使用 `tests/helpers.ts` 模拟 `ctx`

**Target Platform**: DeepSeek Harness 宿主（Node.js 服务端 + Web/Desktop 浏览器端）

**Project Type**: DSH 多行插件组合包（tsdown 打包宿主 ESM 入口与浏览器按需分包）

**Performance Goals**: `tools/change` 事件经既有微任务协调器合批，零自写入事件回环；`change_workdir` 单次校验仅执行必要的 `resolve`/`stat`/`set`

**Constraints**:
- 遵循 `agent.ctx.tools` 作用域单层同名唯一约束（合并影子 + 可逆原地补丁）
- 严格校验目标规范真实路径位于初始工作区根目录内，阻断符号链接与 `../` 逃逸
- 不新增或修改任何 `@deepseek-ai/*` 包依赖版本

**Scale/Scope**: 涉及 `agent-tools`（后端子插件 + 前端配置面板）、`slim-tool-schema`/`bash-instead-of-pwsh` 协作、`official-features` 清理、`rows.ts`、`cordis.patch.yml`、国际化资源、文档与测试

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结果 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不修改 `package.json` 中的 `@deepseek-ai/*` 依赖版本与 `pnpm-workspace.yaml`；通过轻量接口对接 `workingDirectory` 与 `fs` 服务 |
| II. 测试同步 | PASS | 新增 `tests/change-workdir.test.ts`；同步更新 `agent-tools`、`slim-tool-schema`、`official-features`、`client-*` 测试并删除已移除功能的测试；`pnpm check` 与 `pnpm build` 全量回归 |
| III. 文档结构 | PASS | 同步更新 `README.md`、`rows/*/locale/*.json`、`src/client/locales.ts`、`docs/how-it-works.md`、`docs/development.md`、`docs/i18n.md`；保持每条技术信息单一归属且文件/函数均有规范注释 |
| IV. 质量门禁 | PASS | 提交前运行 `pnpm format && pnpm check` 与 `pnpm run full-check` |
| V. 公开引用 | PASS | 全部跟踪文件仅使用仓库相对路径与公网 URL，不含本机绝对路径 |
| VI. 前端 UI 风格 | PASS | `src/client/agent-tools.tsx` 复用既有表单布局、DSH 原生 `Switch` 与 `--dsw-*` 主题令牌；`official-config-panel.tsx` 仅移除 `WorktreeConfigSection` |

Phase 1 设计复核：全部 6 项原则继续 PASS，无偏离项（Complexity Tracking 为空）。

## Project Structure

### Documentation (this feature)

```text
specs/076-change-workdir-tool/
├── spec.md                              # 规格（Approved）
├── issues.md                            # I-001, I-002 需求录入
├── checklists/requirements.md           # 规格质量清单
├── research.md                          # Phase 0 调研结论
├── data-model.md                        # Phase 1 数据模型与状态设计
├── quickstart.md                        # Phase 1 验证指南
├── contracts/
│   └── change-workdir-tool.md           # 工具与路由契约
└── plan.md                              # 本文件
```

### Source Code (repository root)

```text
cordis.patch.yml                         # agent-tools 增配 changeWorkdir: true；official-features 移除 worktree 配置
README.md                                # 更新「优化Agent工具」功能说明
docs/
├── how-it-works.md                      # 更新 agent-tools 与 official-features 机制文档
├── development.md                       # 更新测试清单与文件地图
└── i18n.md                              # 移除 worktreeConfig.* 前端字典分组说明
rows/
├── agent-tools/locale/{zh,en}.json      # 更新行描述涵盖 change_workdir 与 workdir 移除
└── official-features/locale/{zh,en}.json# 移除 Worktree 存放目录描述
src/
├── rows.ts                              # 移除 WORKTREE_CONFIG_PATH
├── tool-change-coordinator.ts           # 扩展工具影子协调状态（记录 slimToolSchema / changeWorkdir 活跃状态）
├── slim-tool-schema/
│   ├── transform.ts                     # 复用/扩展参数裁剪与合并变换辅助
│   └── index.ts                         # 通过共享协调状态生成 bash/pwsh 合并影子
├── bash-instead-of-pwsh/
│   ├── description.ts                   # 提供清理 workdir 引导与可逆原地补丁/恢复辅助
│   └── index.ts                         # 挂载 Git Bash 时配合同步移除/恢复 workdir
├── change-workdir/                      # [新增] change_workdir 工具与 bash/pwsh workdir 移除能力
│   ├── index.ts                         # 插件入口：注册 change_workdir、同步工作区切换与 shell workdir 阴影/补丁
│   ├── path.ts                          # 工作区基准解析、宽松子路径规范化与真实路径边界校验
│   └── shell-workdir.ts                 # bash/pwsh workdir 参数与描述清理及可逆原地补丁逻辑
├── agent-tools/
│   └── index.ts                         # 增加 changeWorkdir volatile 配置项与第四个子插件装配
├── official-features/
│   ├── index.ts                         # 移除 worktreeService 初始化与路由注册
│   └── worktree-config.ts               # [删除]
└── client/
    ├── agent-tools.tsx                  # 增加 changeWorkdir Switch 与草稿/差异逻辑
    ├── official-config-panel.tsx        # 移除 WorktreeConfigSection 与 worktreeApi
    ├── worktree-config.tsx              # [删除]
    └── locales.ts                       # 新增 agentTools.changeWorkdir.*；移除 worktreeConfig.*；更新 officialFeatures.summary
tests/
├── change-workdir.test.ts               # [新增] 路径解析、越界校验、工具执行、shell workdir 裁剪与协作测试
├── agent-tools.test.ts                  # 增加 changeWorkdir 热切换与联合协作断言
├── client-agent-tools.test.ts           # 增加第 4 个开关渲染、草稿与字典断言
├── official-features-route.test.ts      # 路由数由 3 改为 2
├── client-official-features.test.ts     # 移除 Worktree 区块断言，验证两区块顺序
├── worktree-config.test.ts              # [删除]
└── client-worktree-config.test.ts       # [删除]
```

**Structure Decision**: 延续本包功能内聚结构：`change-workdir` 独立目录放在 `src/change-workdir/`，由 `src/agent-tools/index.ts` 按第四个子插件挂载，与 `slim-tool-schema/`、`job-background-wait/`、`bash-instead-of-pwsh/` 保持对称目录组织；「Worktree 配置」相关源码与测试文件完整删除。

## Complexity Tracking

无宪章偏离项。
