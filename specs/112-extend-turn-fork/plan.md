# Implementation Plan: 拓展「体验优化」中的 Turn Fork 能力

**Branch**: `feat/112-extend-turn-fork` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

在「体验优化」功能行新增可热更新开关 `extendTurnFork`（默认开启），并新增前端按需分包 `client.extend-turn-fork.js`：

1. 在 `src/experience-optimization/index.ts`、`src/rows.ts`、`src/row-status.ts` 与 `src/client/experience-optimization.tsx` 注册并暴露 `extendTurnFork` 开关，接入 `GET /api/dsh-practical-tools/status` 与保存即时刷新机制。
2. 在 `src/client/extend-turn-fork.tsx` 订阅并包装 `conversation.chat.node` 槽位中 `key === 'turn-tail'` 的宿主条目组件，保留全部 DSH 原生 Fork 位置、子槽位与样式，仅消除 `branchUnavailable` 与 `hasLaterChatNode` 限制使所有已渲染的 Fork 按钮正常可用。
3. 为冷读崩溃中断（`interrupted`）Turn 提供 `atSeq` 降级边界解析纯函数与重试流程，确保所有可用 Fork 按钮均能成功创建并打开子会话，且关闭开关时可逆还原宿主组件。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js >= 24.9.0（ESM 宿主入口 + CJS 浏览器分包）

**Primary Dependencies**: `@deepseek-ai/cordis`, `@deepseek-ai/schemastery`, `@deepseek-ai/dsh-client-ui-primitives`, `react` 19

**Storage**: DSH 宿主 profile 配置（`cordis.patch.yml` 经宿主 `props.form.mutate` 读写持久化）

**Testing**: Vitest 4（`pnpm test:code` 纯 Node 单测 + `pnpm test:dist` 打包产物回归）+ Playwright 隔离实机测试（同版本 `@deepseek-ai/dsh`）

**Target Platform**: DSH Web 与 Desktop 宿主（现代浏览器前端 + Node 宿主状态路由）

**Performance Goals**: 仅在 `extendTurnFork` 启用时按需加载轻量分包 `client.extend-turn-fork.js`；使用 `WeakMap` 缓存包装快照，不引入额外轮询或重计算

**Constraints**: 遵循宿主依赖版本锁定、DSH 原生 UI 风格、纯函数单测边界、不可在 `SlotCore` 重复声明子槽位、以及隔离实机四项约束

**Scale/Scope**: 扩展现有「体验优化」行第 6 个开关、新增 1 个前端分包与对应单测，更新状态路由与实机测试用例，不改动后端会话持久化或新增宿主行

## Constitution Check

*GATE: Checked before Phase 0 research. Re-checked after Phase 1 design.*

| 原则 | 检查项 | 状态 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | 不变更 `package.json` 与 `pnpm-workspace.yaml` 的任何 `@deepseek-ai/*` 依赖版本 | PASS | 本特性不修改任何依赖版本 |
| II. 测试原则 — 范围 | 补充纯函数单测覆盖配置解析、`readRowStatus`、状态分包调度、节点/快照变换与 `interrupted` 边界解析；不测静态文案、标点、CSS 字面值 | PASS | 见下方纯函数单测边界清单 |
| II. 测试原则 — 单元测试 | 纯 Node 环境下运行，无假 DOM、`renderToStaticMarkup` 或测 mock 自身 | PASS | 纯函数与状态机均与 DOM/React 解耦 |
| II. 测试原则 — 确定性 | 显式 DI 注入 `RowWatchEnv` 与 Slot/Workspace 依赖，无真实短延时，每条用例后还原 | PASS | 沿用既有 `makeCtx` 与 DI 模式 |
| II. 测试原则 — 实机验证 | 涉及前端槽位扩展、Tooltip/按钮交互与会话 Fork，执行四重隔离实机测试 | PASS | 见下方实机测试场景清单 |
| II. 测试原则 — 发布回归 | `package-pack` 与 `dist-freshness` 验证新增 `dist/client.extend-turn-fork.js` 进包且不带入内部目录 | PASS | 随 `pnpm run full-check` 自动执行 |
| III. 文档结构 | 同步更新 `src/client/locales.ts`、`README.md`、`docs/how-it-works.md` 与 `CHANGELOG.md`（合并前） | PASS | 纳入文档同步任务 |
| IV. 质量门禁 | `pnpm format && pnpm run full-check` 退出码 0 | PASS | 纳入最终门禁任务 |
| V. 公开引用 | 提交文件仅含公网 URL 与仓库内路径 | PASS | 外部宿主机本地路径不进入仓库 |
| VI. 前端 UI 风格 | 配置面板复用 `@deepseek-ai/dsh-client-ui-primitives` 的 `Switch` 与 `Button`，Chat 尾部完整沿用宿主原组件与样式 | PASS | 不新增自定义外观元素 |
| VII. 脚本输出克制 | 实机测试脚本输出保持单行 `PASS`/`FAIL`，无刷屏轮询命令 | PASS | 沿用现有实机脚本格式 |

### 纯函数单测边界清单（原则 II）

| 模块 | 被测函数 / 入口 | 覆盖正常与边界分支 |
| --- | --- | --- |
| `src/experience-optimization/index.ts` | `resolveExperienceOptimizationConfig`, `apply` | 含 `extendTurnFork` 默认 `true`、缺失/非布尔回落 `true`、`Volatile` 解包及热更新不影响已有子插件 |
| `src/row-status.ts` | `readRowStatus` | 返回 `extendTurnFork` 布尔状态；`effectiveConfig` 关闭时返回 `false`；行停用时返回 `false`；`loader === undefined` 返回 `null` |
| `src/index.ts` | `apply` | `/api/dsh-practical-tools/status` 返回含 `extendTurnFork` 的完整状态键集 |
| `src/client/experience-optimization.tsx` | `experienceOptimizationDraftFromConfig`, `experienceOptimizationConfigOps` | 6 项开关草稿默认值与非法值补齐；仅对变更字段输出 `set` 操作 |
| `src/client/status.ts` | `startRowWatch` | `extendTurnFork` 从 `true`→`false`→`true` 时按需加载、卸载 fiber 与恢复挂载 |
| `src/client/extend-turn-fork.tsx` | `patchTurnTailNode`, `wrapChatSnapshotForTurnTail`, `resolveInterruptedFallbackSeq`, `executeTurnFork`, `installTurnTailPatch` | 清除 `branchUnavailable` 与未改动时不拷贝；快照 `nodes.get()` 仅将 `anchorSeq` 置为 `-Infinity` 且保留 `timeline`/`blocks` 与缓存身份；`interrupted` 末尾跳过合成 `turn/end`、`step/end` 与 `interrupted-tool-result-*` 找到真实 `seq`、已落盘成功不触发回退、失败后回退重试并打开子会话；空/非法 `slots` 与重复卸载幂等还原 |

### 隔离实机测试场景清单（原则 II）

1. **「体验优化」配置面板与状态路由（A3 / E4）**：`GET /api/dsh-practical-tools/status` 包含 `extendTurnFork: true`；「体验优化」配置面板展示 6 个原生开关且 `extendTurnFork` 默认开启。
2. **非正常结束 Turn Fork 按钮可用性与子会话创建（E7）**：构造带非最终文本节点或报错/停止结束态的对话轮次（`turn-tail` 的 Fork 按钮在原生逻辑下为 `data-unavailable` 禁用态），开启 `extendTurnFork` 时验证该按钮无 `data-unavailable` / `aria-disabled` 且点击可成功创建并跳转打开子会话，且未在其他位置新增或删减 Fork 按钮。
3. **热切换开关还原原生行为**：在「体验优化」关闭 `extendTurnFork` 并保存，验证同一非正常结束 Turn 的 Fork 按钮立即恢复原生 `data-unavailable` 禁用态；重新开启并保存后立即恢复可用，全程控制台零报错。

## Project Structure

### Documentation (this feature)

```text
specs/112-extend-turn-fork/
├── spec.md              # Feature specification
├── research.md          # Repository findings & technical decisions
├── plan.md              # This file
├── data-model.md        # Config, status, and fork-boundary entities
├── quickstart.md        # Validation & real-device test guide
└── tasks.md             # Dependency-ordered tasks (/speckit-tasks)
```

### Source Code (repository root)

```text
tsdown.config.ts                            # CLIENT_CHUNKS 新增 client.extend-turn-fork.js
src/
├── rows.ts                                 # RowName 新增 'extendTurnFork'
├── row-status.ts                           # readRowStatus 新增 extendTurnFork 读取
├── experience-optimization/
│   └── index.ts                            # Config 与 resolveExperienceOptimizationConfig 新增 extendTurnFork
└── client/
    ├── chunk-loader.ts                     # ClientChunkFile 类型兼容
    ├── locales.ts                          # 中英文新增 extendTurnFork 标签、提示与 summary 更新
    ├── experience-optimization.tsx         # SWITCH_FIELDS、草稿与差异计算新增 extendTurnFork
    ├── status.ts                           # CHUNKS 新增 extendTurnFork 按需分包调度
    └── extend-turn-fork.tsx                # 新增：TurnTail 包装、快照透传与 interrupted 边界解析
tests/
├── experience-optimization.test.ts         # 扩展第 6 开关单测
├── row-status.test.ts                      # 扩展 extendTurnFork 状态断言
├── status-route.test.ts                    # 扩展状态路由键集断言
├── client-experience-optimization.test.ts  # 扩展 6 开关草稿与差异写入断言
├── client-status.test.ts                   # 扩展 extendTurnFork 分包调度断言
└── extend-turn-fork.test.ts                # 新增：纯函数单测
.dsh/skills/real-device-test/
├── scripts/browser-test.mjs                # 更新状态键预期、E4 开关数、新增 E7 实机用例
└── references/cases.md                     # 同步实机用例清单
README.md                                   # 「体验优化」清单补充新能力
docs/how-it-works.md                        # 补充「体验优化」行说明与分包计数
```

**Structure Decision**: 延续本仓库 `experience-optimization` 既有的开关管理模式与前端按需分包结构，将新增能力完全收敛在 `src/client/extend-turn-fork.tsx` 独立分包及对应开关配置链路中，不改变功能行总数、行排序或后端会话持久化架构。

## Complexity Tracking

无宪章违规项，无需额外豁免记录。
