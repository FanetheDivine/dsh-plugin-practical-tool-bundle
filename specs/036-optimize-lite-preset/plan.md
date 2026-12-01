# Implementation Plan: 简洁模式优化、工具 Schema 精简行与官方功能开关重构

**Branch**: `feat/036-optimize-lite-preset` | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)
**Status**: Approved

## Open Decisions

无（全部需求与实现边界已在规格阶段实机验证并获用户批准；用户授权自主推进规划、实现与真机测试）。

## Clarifications

- `slim-tool-schema` 经源码核查选择「在每个原生 Agent 的 `agent.ctx` 上注册作用域影子工具定义」而非替换 `ToolExecutor`，原因：`setExecutor()` 卸载后保留 `record.executor = undefined` 导致 live Agent 报 `ToolExecutorUnavailableError`，而 `tools.register()` 在 `agent.ctx` 层既能稳定覆盖外层/预设层定义、又能随 fiber 无损热卸载，且零额外宿主运行时依赖。
- `official-features` 复用宿主 `pluginManager.setPluginEnabled` 写 `cordis.patch.yml`，并对 `conditional: true`（`workspace-dependencies`）采用「删除 profile 显式 `disabled: true` + `hmr.reconcileProfile`」保护，杜绝在非 Desktop 环境误写 `disabled: false`。

## Review Record

- 2026-12-01 | Decision: Approved (用户批准规格并明确授权自主规划、实现与完整真机测试) | Scope: current full plan | Open items: none | Risks: `slim-tool-schema` 依赖 `agent/created`、`agent.ctx.tools.register` 作用域覆盖与 `tools/change` 同步；`official-features` 依赖 `pluginManager.setPluginEnabled` 与 `profileContext.patchPath`；两项均经源码核查并将通过单元测试与完整真机测试验证。

## Summary

本计划交付四个协调模块：
1. **简洁模式精简**：将 `src/codex-behavior/` 压缩为两段静态英文（简洁行动更新 + 证据闭环与止损收敛），并在 `cordis.patch.yml` 的 `preset-lite` `tool-fs` 行添加 `readLimit: 300`。
2. **新增独立宿主功能行 `slim-tool-schema`**：在 `src/slim-tool-schema/` 实现作用域影子裁剪，启用时对所有 native 会话始终移除 `bash`/`pwsh`/`edit`/`write` 的 `sandbox_permissions` 与 `justification` 参数，精简 `bash`/`pwsh` 顶层描述，跳过 PTC 等自定义执行器，停用时无损恢复。
3. **重构「官方功能开关」`official-features`**：改为声明式 6 项宿主行配置表驱动，直接通过 `pluginManager` 写入当前 profile 的 `cordis.patch.yml`（含 `workspace-dependencies` 条件停用行保护），删除 `storageDomain`、运行期 preset 改写与重启轮询重施加；升级前端配置页，逐项展示实际变更内容、局限范围、受管行状态与已禁用行汇总。
4. **文档、元信息与依赖清理**：更新 7 行清单、`rows/slim-tool-schema/`、`README.md`（按用户明确要求写入两条说明）、`docs/`、清理冗余 `@deepseek-ai/dsh-storage-domain`/`@deepseek-ai/dsh-storage`/`zod` 依赖，并补齐单元测试与真机端到端测试。

## Technical Context

**Language/Version**: TypeScript 6.x (ESM), Node.js >= 24.9.0, React 18 (client UI)
**Primary Dependencies**: `@deepseek-ai/cordis` ~4.1.0, `@deepseek-ai/dsh-*` locked to `0.2.2-rc.5`, `yaml` ^2.9.1
**Storage**: 移除独立存储域；官方功能开关直接持久化到当前 profile 的 `cordis.patch.yml`
**Testing**: Vitest 4 (`code` 与 `dist` 两个 project)、`npm pack --dry-run` 打包回归、临时隔离 profile 真机测试与 Playwright 浏览器校验
**Target Platform**: DeepSeek Harness `0.2.2-rc.5`（Web 与 Desktop，Windows/POSIX）
**Project Type**: DSH 插件包（多宿主入口 + 单浏览器闭包产物）
**Constraints**: 不修改官方预设声明、不引入本机绝对路径或外部相对路径、遵循 Biome 格式化与 lint 门禁

## Constitution Check

*GATE: Must pass before implementation.*

- [x] **Principle I（宿主依赖版本）**：全部保留的 `@deepseek-ai/dsh-*` 依赖保持 `0.2.2-rc.5` 锁定，并与 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 一一对应；移除不再使用的 `@deepseek-ai/dsh-storage-domain`、`@deepseek-ai/dsh-storage` 与 `zod` 时同步清理两处。
- [x] **Principle II（测试同步）**：同步新增/更新 `tests/codex-behavior.test.ts`、`tests/lite-preset.test.ts`、`tests/slim-tool-schema.test.ts`、`tests/official-features-*.test.ts`、`tests/client-official-features.test.ts`、`tests/row-status.test.ts`、`tests/metadata.test.ts`、`tests/package-pack.test.ts`；全部单元测试使用 `tests/helpers.ts`；执行完整真机端到端验证。
- [x] **Principle III（文档结构）**：同步更新 `README.md`、`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md`、`locale/*.json`、`rows/*/locale/*.json`。其中 `README.md` 包含两条用户明确要求的补充说明（已知风险与预期功能），已按 Governance 登记至下方 Complexity Tracking。
- [x] **Principle IV（质量门禁）**：每阶段变更后运行 `pnpm format && pnpm check`，收尾运行 `pnpm full-check`。
- [x] **Principle V（公开引用）**：全部代码、文档、测试、specs 仅使用仓库内相对路径、占位符路径或公网 URL。

## Project Structure

### Documentation (this feature)

```text
specs/036-optimize-lite-preset/
├── spec.md              # 规格与实机调研结论（Approved）
├── plan.md              # 本计划（Approved）
├── research.md          # 源码核查与方案对比
├── data-model.md        # 数据结构、状态机与路由载荷
├── quickstart.md        # 检查与真机验收步骤
└── tasks.md             # 分阶段任务清单
```

### Source Code (repository root)

```text
cordis.patch.yml                          # 新增 slim-tool-schema 行；preset-lite tool-fs 增加 readLimit: 300
package.json                              # 新增 ./slim-tool-schema 导出；清理冗余存储依赖；更新描述
pnpm-workspace.yaml                       # 同步清理已移除 dsh-* 的 minimumReleaseAgeExclude 条目
tsdown.config.ts                          # 宿主入口新增 slim-tool-schema
locale/{zh,en}.json                       # 更新总包描述（七行 + 简洁模式）
rows/slim-tool-schema/{icon.svg,locale/{zh,en}.json}  # 新增行元数据与图标
rows/official-features/locale/{zh,en}.json            # 更新六项宿主行描述

src/
├── rows.ts                               # 新增 slimToolSchema 行 id 与 RowName
├── row-status.ts                         # 状态汇总加入 slimToolSchema
├── codex-behavior/
│   ├── prompts.ts                        # 精简为 CONCISE_UPDATES 与 EVIDENCE_AND_STOP_LOSS
│   └── index.ts                          # 注册两段（100, 110）
├── slim-tool-schema/
│   ├── index.ts                          # 独立行入口：监听 agent/created 与 tools/change，维护作用域影子
│   └── transform.ts                      # 纯函数：裁剪参数与精简 bash/pwsh 顶层描述
├── official-features/
│   ├── catalog.ts                        # 6 项声明式宿主行清单
│   ├── loader.ts                         # 宿主 loader 条目查找与状态判定（移除 preset 枚举）
│   ├── patch.ts                          # 读取 profile 显式禁用行 & 条件行清除覆写辅助
│   ├── state.ts                          # 汇总 6 项功能、行明细与 disabledRows
│   ├── queue.ts                          # 串行队列（复用）
│   └── index.ts                          # 通过 pluginManager 写入 profile，提供 GET/POST 路由（删除 apply.ts、store.ts）
└── client/
    ├── locales.ts                        # 更新 6 项名称、变更说明、局限说明、行状态与禁用行汇总文案
    └── official-features.tsx             # 升级配置页 UI：展示变更范围、局限、每行状态与已禁用行汇总

tests/
├── codex-behavior.test.ts                # 更新两段断言
├── lite-preset.test.ts                   # 断言 tool-fs readLimit: 300
├── slim-tool-schema.test.ts              # 新增：纯变换 + 作用域影子 + PTC 跳过 + 热卸载
├── official-features-*.test.ts           # 重构适配 profile 写入与 6 项清单（删除旧 preset/reapply/store 测试）
├── client-official-features.test.ts      # 更新面板渲染、局限文案与已禁用行汇总断言
├── row-status.test.ts                    # 纳入 slimToolSchema
├── status-route.test.ts                  # 纳入 slimToolSchema
├── metadata.test.ts                      # 纳入 slim-tool-schema 行资源检查
└── package-pack.test.ts                  # 纳入 dist/slim-tool-schema.mjs 与 rows/slim-tool-schema/*
```

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --- | --- | --- |
| `README.md` 包含一条已知风险提示（始终清理沙箱参数）与一条预期功能说明（去除 `bash` 的 `description` 入参字段），偏离宪章原则 III「README 只写功能简介、已知风险归属 `docs/known-risks.md`」 | **用户要求**：用户在需求澄清中两次明确指示将这两条说明直接写进 `README.md`；按宪章 Governance「用户的明确要求优先于本宪章」，`README.md` 写入这两条说明，`docs/known-risks.md` 仅通过链接引用而不复述 | 仅写入 `docs/known-risks.md` 会违背用户明确要求，因为插件用户在 DSH 插件详情页直接阅读的是 `README.md` |
