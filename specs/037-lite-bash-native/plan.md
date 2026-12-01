# Implementation Plan: 简洁模式在 Windows 使用 dsh-bash-native 的 bash

**Branch**: `feat/037-lite-bash-native` | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/037-lite-bash-native/spec.md`

**Status**: Waived

**Note**: 用户批准规格后要求自行推进实现、合并 PR 与发版；计划审查按委托豁免，风险记录在 Review Record。

## Open Decisions

None.

## Clarifications

### Session 2026-12-02

- [P-001] Q: 引擎状态在预设注册时决定，还是每个会话单独判定？ -> A: 在预设注册时判定一次；修复引擎后重启宿主。
- [P-002] Q: 用什么机制让 `lite` 的 shell 行随引擎状态变化？ -> A: 把 `preset-lite` 行改为本包模块，由它在注册预设前探测引擎并组合行。声明式 `!!js` 探测依赖包解析与行顺序，拒绝采用。
- [P-003] Q: 引擎“校验失败”的判定标准？ -> A: `engine.lock.json` 的文件大小与 sha256 匹配，且引擎能被成功启动并输出版本。
- [P-004] Q: 第三方执行器如何在预设行中解析？ -> A: 新增本包导出 `./lite-bash-executor`，运行时再导出 `dsh-bash-native` 的默认插件；预设行只命名本包子路径。
- [P-005] Q: 失败告警写到哪里？ -> A: `ctx.logger.warn`，一条，包含引擎路径与原因。
- [P-006] Q: 子行的 `!!js` 表达式如何处理？ -> A: 本包行标记 `Symbol.for('cordis.group')`，让 Loader 保留子表达式，由预设注册表在挂载时求值。
- [P-007] Q: 非 Windows 如何组合？ -> A: 不探测、不改动原有 `lite` 行。
- [P-008] Q: 依赖声明？ -> A: `dependencies` 精确 `0.3.8`；锁文件更新。
- [P-009] Q: 测试策略？ -> A: 纯函数组合测试 + 探针单元测试（文件与进程接缝）+ 包内容测试 + Windows 真机端到端。
- [P-010] Q: 文档与元数据？ -> A: README、how-it-works、known-risks、locale、CHANGELOG 同步，并在计划 Review Record 记录委托豁免。

## Review Record

- [2026-12-02] | Decision: Waived | Scope: current full document | Open items: none | Risks: 用户委托自行推进；引擎探测在预设注册时执行一次；预设编辑器不再以宿主 `@deepseek-ai/dsh-agent-preset` 行管理 `lite`；依赖体积约 51 MB

## Summary

Windows 上的 `lite` 预设由本包模块在注册前探测 dsh-bash-native 0.3.8 的打包引擎。引擎通过校验时，预设把原本的 `tool-pwsh` 行替换为隔离的 shell 组（bash-native 执行器 + `bash` 工具）；校验失败时保持原有 `pwsh` 行并记录 warning。非 Windows 与其它预设保持原样。执行器通过本包的 `./lite-bash-executor` 子路径导出，使预设行在宿主基址下仍能解析第三方模块。

## Technical Context

**Language/Version**: TypeScript 6，Node >=24.9，ESM

**Primary Dependencies**: dsh-bash-native 0.3.8（运行时，精确）；宿主 `@deepseek-ai/dsh-tool-bash`、`@deepseek-ai/dsh-tool-pwsh`（预设行，宿主已有）；本包现有 yaml

**Storage**: 无新增持久化；引擎校验记录来自依赖包内 `engine.lock.json`

**Testing**: vitest 单元测试 + `real-device-test` Windows 端到端

**Target Platform**: Windows 10/11 x64；其它平台保持宿主 shell

**Project Type**: DSH 插件包（host 插件入口 + 预设声明 + Web 前端）

**Performance Goals**: 预设注册时一次校验，哈希 16 MB + 一次进程启动，目标 < 2 s；不影响会话首步

**Constraints**: 依赖体积约 51 MB；引擎不可用时回退 `pwsh`；同进程只判定一次

**Scale/Scope**: 一个预设、一个新增 host 行、一个执行器桥接导出、约 4 个源码文件

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 结果 | 说明 |
| --- | --- | --- |
| I 宿主依赖版本 | PASS | 不新增 `@deepseek-ai/*` 依赖；dsh-bash-native 精确 0.3.8，其传递依赖由该包自身声明 |
| II 测试同步 | PASS | 新增/更新 `tests/lite-preset.test.ts`、探针测试、package-pack、真机报告 |
| III 文档结构 | PASS | README 功能简介、docs 机制与风险、locale 元数据、CHANGELOG 分支条目 |
| IV 质量门禁 | PASS | 合并前运行 `pnpm format && pnpm check && pnpm build` |
| V 公开引用 | PASS | 文档与代码只使用包名、仓库内路径与占位符，不写本机绝对路径 |

**Post-design re-check**: PASS（设计未引入新的宿主依赖或外部路径）。

## Project Structure

### Documentation (this feature)

```text
specs/037-lite-bash-native/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── lite-preset.md
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── lite-preset/
│   ├── index.ts          # 预设行插件：探测、组合、注册、warning
│   ├── compose.ts        # 纯函数：按平台与引擎状态生成 plugins
│   └── probe.ts          # 引擎校验：锁文件、哈希、启动探针
├── lite-bash-executor.ts # 再导出 dsh-bash-native 默认插件
└── index.ts              # 根行不变

cordis.patch.yml          # preset-lite 行的 name 改为本包模块，config 保持
package.json              # dependency + exports + files 无需变更
tsdown.config.ts          # 新增两个 host 入口
tests/
├── lite-preset.test.ts   # 组合、平台、两种状态、依赖与声明
└── lite-preset-probe.test.ts
```

**Structure Decision**: 新增 `src/lite-preset/` 承载预设注册与探测；`src/lite-bash-executor.ts` 只做第三方执行器桥接。现有七行与前端不变。

## Implementation Design

### 预设行替换

`cordis.patch.yml` 的 `preset-lite` 行保持 `id`、`config.id/name/description/order/plugins`，把 `name` 从 `@deepseek-ai/dsh-agent-preset` 改为 `dsh-plugin-practical-tool-bundle/lite-preset`。新模块导出 `name`、`inject: ['agentPresets']`、`Config`（手工校验）与 `apply`，并在 `apply` 上设置 `Symbol.for('cordis.group')`，让 Loader 保留 `plugins` 中的 `!!js` 节点。

### 组合规则

- 非 Windows：原样调用 `ctx.agentPresets.register(config)`。
- Windows 且引擎就绪：把 `id: tool-pwsh` 行标记为 `disabled: true`，在其位置插入：
  - `id: lite-bash-shell`，`name: cordis:group`，`group: true`，`isolate: { shell: true }`
  - 子行 1：`id: bash-native`，`name: dsh-plugin-practical-tool-bundle/lite-bash-executor`，`config: { confine: true, requireEngineOnLoad: false }`
  - 子行 2：`id: tool-bash`，`name: '@deepseek-ai/dsh-tool-bash'`
- Windows 且引擎未就绪：保持原 `tool-pwsh` 行启用、`tool-bash` 行停用，记录 warning。

### 引擎探测

- 通过 `createRequire(import.meta.url).resolve('dsh-bash-native/package.json')` 定位依赖包根。
- 读取 `engine.lock.json.artifact`，校验 `bytes` 与 `sha256`。
- 以 10 秒超时同步启动引擎 `--version`，要求退出码为 0 且输出非空。
- 任一步失败返回 `{ ready: false, enginePath, reason }`；异常不向外抛。

### 生命周期

- `apply` 中 `await ctx.agentPresets.register(definition)`，用 `ctx.effect` 释放。
- 预设行热替换时若出现 `Duplicate agent preset: lite`，记录 warning 并保留旧注册，行为与 dsh-bash-native 的升级路径一致。
- 探测只在预设注册时执行一次。

### 告警文案

`lite: bash engine unavailable, keeping pwsh. <reason> (engine: <path>)`。引擎路径来自锁记录；不在文档中写死。

### 执行器桥接

`src/lite-bash-executor.ts`：

```ts
export { default } from 'dsh-bash-native';
```

`package.json` 新增 `./lite-bash-executor` 导出，`tsdown.config.ts` 新增 `lite-bash-executor` 与 `lite-preset` 入口。

## Risks

- 依赖包升级导致 `engine.lock.json` 结构或执行器默认导出变化：探针与桥接测试在漂移时失败。
- 预设编辑器不再通过宿主 `@deepseek-ai/dsh-agent-preset` 行编辑 `lite`：用户未要求编辑能力；在 known-risks 记录。
- 修复引擎后需重启宿主：在 README 与 known-risks 记录。
- Windows 真机才可验证引擎启动；CI 仅跑单元与打包测试。