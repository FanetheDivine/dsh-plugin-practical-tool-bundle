# Implementation Plan: 合并优化 Agent 工具行并消除工具变更事件风暴

**Branch**: `fix/069-tools-change-storm` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/069-tools-change-storm/spec.md`

**Status**: Approved

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-18

- 沿用规格阶段确认的 `D-001` 至 `D-008`：三个能力共用宿主级协调机制，新行 id 为 `agent-tools`，配置键为 `slimToolSchema`、`jobBackgroundWait`、`bashInsteadOfPwsh` 并保留可选 `bashPath`，Plugins 页配置面板保存后持久化并热重载，README 合并原三节为无序列表，旧三行入口与元数据全部移除。
- 实现路径通过读取本地宿主与仓库源码收敛：宿主 `tools.register()`、释放函数与 `tools.restrict()` 同步发出 `tools/change`；配置面板复用 `plugins.row.config` 槽位与 `props.form` 宿主配置表单；新行导出 `Config` schema 使宿主设置服务投影配置命名空间；配置面板作为 `client.agent-tools.js` 按需分包随行状态装卸。
- [D-009] Q: 是否批准当前完整实现计划？ -> A: 批准。
- 2026-12-18 用户追加真实宿主探针与实机验证要求，沿用规格 `D-009` 与 `D-010`：协调器内嵌有界计数与三个能力副作用计数，根行提供认证探针路由，POST 压力动作受 `DSH_PRACTICAL_TOOLS_PROBE=1` 门控并通过真实 Agent 作用域工具注册与释放触发事件；实机驱动覆盖新旧功能并保留 profile、产物与运行中的 GUI。
- [D-010] Q: 是否批准补充后的完整实现计划？ -> A: 批准。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖宿主 `tools/change` 同步发出语义、`Config` schema 投影与 `plugins.row.config` 的 `props.form`；合并后旧三行入口移除，已有 profile 旧行条目需用户清理。
- 2026-12-18 | Decision: Approved | Scope: appended real-device probe verification | Open items: none | Risks: 探针压力动作依赖宿主 Agent 作用域工具注册接口与本机 Git Bash；实机现场需保留运行中的 GUI。

## Summary

把 `bash-instead-of-pwsh`、`slim-tool-schema`、`job-background-wait` 三行合并为新行 `agent-tools`「优化Agent工具」，新行配置提供三个布尔开关与可选 `bashPath`，并在 Plugins 页提供三个原生开关与路径输入；三个能力内部共用宿主级 `tools/change` 协调器，外部事件按微任务合批为每项能力每批最多一次全量同步，影子注册、释放与工具限制写入期间同步发出的事件被共同忽略。同步更新包导出、行元数据、构建与客户端分包、README、技术文档与测试。

## Technical Context

**Language/Version**: TypeScript 6.0（ESM，`tsdown` 打包，Node.js 24）

**Primary Dependencies**: `@deepseek-ai/cordis`、`@deepseek-ai/schemastery ~3.20.0`（新增运行时依赖，用于新行 `Config` schema）、宿主 `tools`/`agents`/`systemPrompt` 服务、前端 `@deepseek-ai/dsh-client-ui-primitives` 与 `@deepseek-ai/dsh-client-ui-plugin-manager` 槽位类型

**Storage**: profile `cordis.patch.yml` 行配置，经宿主 `configForms` 与 `configEditor` 持久化并热重载

**Testing**: Vitest 代码测试与产物测试；`pnpm format && pnpm check`；`pnpm build` 产物测试；`real-device-test` 在 DSH `0.3.0-rc.2` 真实宿主运行后端与浏览器驱动

**Target Platform**: DSH 宿主 `@deepseek-ai/dsh@0.3.0-rc.2` 与 Web/桌面客户端

**Project Type**: DSH 插件（宿主功能行 + 浏览器配置分包）

**Performance Goals**: 一次同步 `tools/change` 批次包含 M 次事件、N 个活跃 Agent 时，三个能力合计最多 3 次全量同步；影子写入不再触发任何能力重同步，跨功能回环为 0；真实宿主压力批次刷新最大耗时低于 250ms、单能力同步最大耗时低于 200ms

**Constraints**: 不修改宿主包；保留三行原有行为与异步挂载回滚语义；旧三行入口与元数据全部移除

**Scale/Scope**: 新增 `src/tool-change-coordinator.ts`、`src/agent-tools.ts`、`src/agent-tools/index.ts`、`src/agent-tools/probe.ts`、`src/client/agent-tools.tsx` 与 `rows/agent-tools/`；修改三个能力模块、根行探针路由、客户端状态与字典、`cordis.patch.yml`、`package.json`、`tsdown.config.ts`、测试、实机驱动与文档；删除三行旧入口、元数据与构建项

## Constitution Check

- **I. 宿主依赖版本**：新增 `@deepseek-ai/schemastery` 使用与宿主一致的 `~3.20.0`，并列入 `minimumReleaseAgeExclude` 已有条目，通过 `pnpm peers check` 与依赖版本测试。
- **II. 测试同步（不可协商）**：新增协调器、合并行配置与配置面板测试，更新旧三行相关测试、元数据、打包、产物新鲜度与客户端分包测试；`pnpm check` 与 `pnpm build` 覆盖。
- **III. 文档结构**：同步更新 `README.md`、`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md` 与行元数据；机制、风险与流程各归其位。
- **IV. 质量门禁**：实施后运行 `pnpm format && pnpm check`，构建后运行产物测试。
- **V. 公开引用**：不引入本机绝对路径或非公网 URL。
- **VI. 前端 UI 风格**：配置面板使用宿主 `Switch`、`Input`、`Button` 与 `--dsw-*` 主题令牌，遵循 DSH 原生配置表单布局。

## Project Structure

### Documentation (this feature)

```text
specs/069-tools-change-storm/
├── spec.md
├── issues.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── agent-tools.ts                 # 新行入口桶
├── agent-tools/index.ts           # 新行 schema、配置解析与按配置装配
├── agent-tools/probe.ts           # 探针路由与压力动作处理
├── tool-change-coordinator.ts     # 宿主级 tools/change 合批与自写入屏蔽
├── bash-instead-of-pwsh/index.ts  # 订阅与写入改用协调器
├── slim-tool-schema/index.ts      # 订阅与写入改用协调器
├── job-background-wait/shadow.ts  # 订阅与写入改用协调器
├── rows.ts                        # 行 id 与状态映射更新
├── client/
│   ├── locales.ts                 # 新行配置面板中英文字典
│   ├── status.ts                  # 新增 client.agent-tools.js 按需分包
│   └── agent-tools.tsx            # 新行配置面板、槽位注册与纯配置逻辑
rows/agent-tools/{locale/zh.json,locale/en.json,icon.svg}
tsdown.config.ts                   # 主机入口与客户端分包更新
package.json                       # exports 与依赖更新
cordis.patch.yml                   # 单行声明与默认配置
tests/
├── tool-change-coordinator.test.ts
├── agent-tools.test.ts
├── agent-tools-probe.test.ts
├── client-agent-tools.test.ts
└── 既有测试与元数据、打包、产物测试更新
docs/
├── how-it-works.md
├── known-risks.md
└── development.md
README.md
```

**Structure Decision**: 新行入口使用 `src/agent-tools.ts` 桶 + `src/agent-tools/` 模块，客户端配置面板使用单文件分包 `src/client/agent-tools.tsx`；三个能力目录保留为内部模块，外部只暴露 `agent-tools`。

## Complexity Tracking

无宪章偏离。
