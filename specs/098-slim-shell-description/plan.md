# Implementation Plan: 升级 DSH 至 0.3.0-rc.5 并裁剪 bash/pwsh 的 description 参数

**Branch**: `feat/098-slim-shell-description` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Summary

将插件全部宿主依赖对齐升级至 `@deepseek-ai/dsh@0.3.0-rc.5`，并扩展「Agent优化」行的 `slimToolSchema` 能力：在原生会话中移除 `bash` 与 `pwsh` 的 `description` 参数及顶层描述中的 `Provide \`description\` before \`command\` in the arguments.` 引导句，在 `execute`/`presentCall`/`presentResult` 入口剥离空串或非字符串 `description`，并通过共享可逆原地补丁确保与 `changeWorkdir`、`bashInsteadOfPwsh` 在任意开关组合与热切换下无冲突协同与精确恢复。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js >= 24.22.3（ESM）

**Primary Dependencies**: `@deepseek-ai/dsh-*@0.3.0-rc.5`、`@deepseek-ai/cordis@~4.2.1`、`@deepseek-ai/cordis-plugin-loader@~1.2.1`、`@deepseek-ai/schemastery@~3.20.1`

**Storage**: N/A（无新增持久化存储，复用既有 profile 配置项 `slimToolSchema`）

**Testing**: Vitest（`pnpm test:code` 源码纯逻辑单测、`pnpm test:dist` 产物打包回归）、Biome、tsc、隔离同版本真实 `@deepseek-ai/dsh@0.3.0-rc.5` 实机测试

**Target Platform**: DSH 宿主（Windows / macOS / Linux，重点覆盖 Windows Git Bash 与 `pwsh` 双路径）

**Project Type**: DSH 多行插件组合包（后端 Cordis 插件 + 既有前端配置字典更新）

**Performance Goals**: 保持工具变更协调器微任务合批与自写入屏蔽，跨能力事件回环保持 0，同步耗时无明显退化

**Constraints**: 严格遵循宪章原则 I–VII；不新增配置开关；不改动前端工具视图槽位；PTC 等自定义执行器会话继续跳过

**Scale/Scope**: 涉及依赖清单更新、2 个工具裁剪模块改造、1 个共享原地补丁抽取、对应单元测试与实机验证断言更新，以及文档与文案同步

## Constitution Check

*GATE: Phase 0 与 Phase 1 设计后逐条复核，全部通过。*

| 原则 | 检查项 | 结论 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | 全部 `@deepseek-ai/dsh-*` 锁定 `0.3.0-rc.5`、`peerDependencies` 使用 `>=0.3.0-rc.5`、对齐 `cordis`/`schemastery`/`cosmokit` 与 `minimumReleaseAgeExclude`，运行 `pnpm peers check` | 通过 | 实施阶段同步更新 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml` 并验证 `tests/dependency-versions.test.ts` 与 `pnpm peers check` |
| II. 测试原则 — 范围 | 仅测插件自身行为、`package-pack` 与 `dependency-versions`，不测静态文案、README 与脚本原文 | 通过 | 单测聚焦纯变换函数、作用域影子、原地补丁与依赖版本校验 |
| II. 测试原则 — 单元测试 | 纯 Node 环境下测输入输出与边界（空值、空白、非字符串、冲突、重复调用、任意开关组合与恢复），核心出错必失败，无假 DOM | 通过 | 见下方「函数边界清单」 |
| II. 测试原则 — 确定性 | 脱离宿主机确定性运行，显式依赖注入，测试后还原状态，无真实短延时 | 通过 | 复用 `tests/helpers.ts` 的确定性内存上下文与 `queueMicrotask` 刷新 |
| II. 测试原则 — 实机验证 | 涉及宿主版本升级与真实宿主工具装载/对话链路，执行四重隔离的 `0.3.0-rc.5` 实机测试 | 通过 | 见下方「隔离实机场景」；完成后在交付总结再次说明目标版本 `0.3.0-rc.5` |
| II. 测试原则 — 发布回归与升级提醒 | `pnpm format && pnpm run full-check` 覆盖 `package-pack` 与产物新鲜度；提醒用户实机验证结论与版本 | 通过 | 交付前执行全量门禁并报告 `0.3.0-rc.5` 实机结果 |
| III. 文档结构 | 同步 `src/client/locales.ts`、`docs/how-it-works.md`、`docs/known-risks.md`，遵循单一归属与链接引用规则 | 通过 | 仅更新对应归属文档，不复述 |
| IV. 质量门禁 | 交付前通过 `pnpm format && pnpm run full-check` | 通过 | 纳入最终验收任务 |
| V. 公开引用 | 全部跟踪文件仅含公网 URL 与仓库内相对路径 | 通过 | `specs/` 与代码、文档均不含本机路径 |
| VI. 前端 UI 风格 | 本次不新增或修改前端组件布局，仅更新既有 `slimToolSchema.hint` 字典文案 | 通过 | 复用既有 DSH 原生 `Switch` 与面板结构 |
| VII. 脚本输出克制 | 本次仅在既有 `.dsh/skills/real-device-test/scripts/browser-test.mjs` 的 E2 断言中增加 `description` 校验，不引入全表刷新或冗长输出 | 通过 | 保持既有单行状态检查格式 |

## Project Structure

### Documentation (this feature)

```text
specs/098-slim-shell-description/
├── spec.md              # 已确认的需求规格
├── research.md          # 仓库调研、0.3.0-rc.5 契约核实与技术决策
├── plan.md              # 本实现计划
├── quickstart.md        # 端到端验证步骤与预期结果
└── tasks.md             # 下一步 /speckit-tasks 生成的任务清单
```

> 注：本特性不涉及持久化数据实体，也不新增外部 HTTP/RPC 接口，省略 `data-model.md` 与 `contracts/`。

### Source Code (repository root)

```text
package.json                                         # 升级 @deepseek-ai/dsh-* 至 0.3.0-rc.5 及对齐 cordis/schemastery
pnpm-workspace.yaml                                  # 更新 minimumReleaseAgeExclude 至 0.3.0-rc.5 及新传递包版本
pnpm-lock.yaml                                       # pnpm install 生成的锁文件
src/
├── slim-tool-schema/
│   ├── transform.ts                                 # 扩展 bash/pwsh description 参数、顶层引导句与无效入参剥离
│   ├── in-place.ts                                  # 共享可逆原地补丁（WeakMap，记录并恢复 description/parameters/回调）
│   └── index.ts                                     # 支持对自有层 bash 走共享原地补丁及卸载精确恢复
├── change-workdir/
│   └── shell-workdir.ts                             # 复用共享原地补丁；stripSandbox 生效时联动裁剪 description 与引导句
└── client/
    └── locales.ts                                   # 更新 slimToolSchema.hint 中英文说明
tests/
├── slim-tool-schema.test.ts                         # 新增 description 裁剪、无效入参剥离、自有层原地补丁与恢复测试
└── change-workdir.test.ts                           # 扩展组合协同测试覆盖 description 与 workdir 任意开关顺序
docs/
├── how-it-works.md                                  # 更新「精简工具 Schema」能力说明
└── known-risks.md                                   # 更新宿主版本 0.3.0-rc.5 及契约说明
.dsh/skills/real-device-test/scripts/
└── browser-test.mjs                                 # E2 补充验证 bash/pwsh 请求 Schema 不含 description 参数与引导句
```

**Structure Decision**: 延续既有单仓库多入口结构，只在 `src/slim-tool-schema/` 下抽取一个极简的 `in-place.ts` 共享可逆原地补丁模块，避免 `slim-tool-schema` 与 `change-workdir` 重复维护 `WeakMap` 状态。

## 函数边界清单

| 模块 | 函数 / 导出 | 输入边界与异常路径 | 预期输出与不变量 |
| --- | --- | --- | --- |
| `src/slim-tool-schema/transform.ts` | `stripShellDescriptionGuidance(description)` | 含标准英文引导句、位于句中或句尾、大小写差异、多余空白、不含引导句、空串 | 命中时移除引导句并收敛多余空白；未命中返回原串引用 |
| `src/slim-tool-schema/transform.ts` | `stripInvalidDescriptionArg(args)` | 非对象、`null`、无 `description` 键、非空字符串 `description`、空串 `""`、纯空白 `"   "`、`undefined`、`null`、数字/布尔 `description` | 非对象/无键/有效非空字符串原样返回原引用；无效 `description` 返回浅克隆对象且不含 `description` 键 |
| `src/slim-tool-schema/transform.ts` | `slimToolDefinition(tool)` | `bash`/`pwsh`（仅含沙箱参数、仅含 `description` 参数、仅含引导句、同时含两者、全部不含）、`edit`/`write`（含/不含沙箱参数，含无关 `description`）、非目标工具如 `read` | `bash`/`pwsh` 移除沙箱与 `description` 参数及引导句并包装 `execute`/`presentCall`/`presentResult`；`edit`/`write` 仅移除沙箱参数且不改描述与回调；无变更或非目标返回 `undefined` |
| `src/slim-tool-schema/in-place.ts` | `applyInPlaceToolPatch(tool, build)` / `restoreInPlaceTool(tool)` | 首次补丁、重复补丁（期间外部如 `decorateBashTool` 更新了 `description` 或 `execute`）、`build` 返回 `undefined`、重复恢复、未补丁对象恢复 | 外部更新被捕获为最新原始值；恢复时仅还原未被外部覆写的字段并清理 `WeakMap` 记录；`execute`/`presentCall`/`presentResult` 完整恢复 |
| `src/slim-tool-schema/index.ts` | `syncAgentShadows` / `apply` | `changeWorkdir` 开启 vs 关闭、`bashInsteadOfPwsh` 挂载自有层 `bash`、`tools.register` 抛重名冲突、PTC 自定义执行器、`tools/change` 重注册、停用卸载与 `agent/disposed` | `changeWorkdir` 关闭且自有层重名时回退原地补丁；停用或 `onReleaseTool` 时释放影子并恢复原地补丁；PTC 会话保持原始引用 |
| `src/change-workdir/shell-workdir.ts` | `buildShellShadowDefinition(original, options)` / `installShellWorkdirSync` | `{ stripSandbox: true/false, stripWorkdir: true/false }`、与 `slimToolSchema` 任意启停顺序、同时存在 `workdir` 与无效 `description` 的入参 | `stripSandbox: true` 时同步裁剪沙箱与 `description` 参数及引导句，包装回调同时剥离 `workdir` 与无效 `description`；`stripSandbox: false` 时仅处理 `workdir` |

## 隔离实机场景

针对 `@deepseek-ai/dsh@0.3.0-rc.5` 执行四重隔离实机测试（使用 `.dsh/skills/real-device-test` 全流程）：

1. **宿主版本对齐与装载（A1–A4）**：隔离缓存独立安装 `@deepseek-ai/dsh@0.3.0-rc.5`，确认根行与全部功能行正常激活、版本与产物哈希一致、探针错误数为 0。
2. **原生 `bash` 与 `pwsh` Schema 裁剪与真实执行（E1–E2）**：
   - 切至完全权限挂载 Git Bash `bash`，校验发送给模型的 `bash` Schema 不含 `workdir`、`description` 参数，且顶层描述不含 `pass \`workdir\`` 与 `Provide \`description\` before \`command\``。
   - 切回工作区内修改恢复 `pwsh`，校验发送给模型的 `pwsh` Schema 不含 `workdir`、`description`、`sandbox_permissions`、`justification` 参数，且顶层描述不含对应引导句。
   - 确认探针事件合批、屏蔽与跨能力零回环保持通过。
3. **配置面板热切换（E3）**：关闭再重新开启「精简工具 Schema」并保存，确认活跃监听、profile 持久化正常且控制台零报错。
4. **前端界面与路由回归（B1–B8、C1–C8）**：确认升级至 `0.3.0-rc.5` 后现有侧栏、右键菜单、悬停引用、手机断点与全部后端路由无宿主漂移回归。

## Complexity Tracking

无宪章违规项，无需记录偏离。
