# Implementation Plan: 简洁模式预设

**Branch**: `feat/035-lite-preset` | **Date**: 2026-11-29 | **Spec**: [spec.md](./spec.md)

**Status**: Approved

## Open Decisions

无。

## Clarifications

### Session 2026-11-29

- [P-001] Q: 撤销方式？ -> A: 删除 `standard-codex` 行与模块；`codex-behavior` 模块保留给 lite 使用。
- [P-002] Q: lite 声明位置？ -> A: `cordis.patch.yml` 的 `insert` 列表新增 `preset-lite` 行，不改官方声明。
- [P-003] Q: `send_message` 实现？ -> A: 手写工具定义，只调用 `subagents.resolveName` 与 `sendMessage`；身份段用 `systemPrompt.context`，段位 `SUBAGENT_DELEGATION`。
- [P-004] Q: 三段位置？ -> A: `codex-behavior` 子行注册，段序 100、110、120。
- [P-005] Q: standard 基线对照？ -> A: 另建一个不安装本包的 profile，取 standard 系统提示词做逐字比较。
- [P-006] Q: 版本？ -> A: 发布 2.0.2，写明撤销 2.0.1 的标准模式改写。

## Review Record

- 2026-11-29 | Decision: Approved | Scope: current full document | Open items: none | Risks: lite 声明较长，升级宿主时需同步模块清单；对照 profile 需要安装官方 bundle

## Summary

删除 v2.0.1 的标准模式叠加行，新增简洁模式预设：16 个工具、空 persona 前缀、三段 Codex 行为提示词，以及自带的 `send_message` 子行。

## Technical Context

**Language/Version**: TypeScript 6，Node.js ≥ 24.9，pnpm 11

**Primary Dependencies**: 宿主 `@deepseek-ai/*`，本包运行时 `yaml`。不新增依赖

**Testing**: vitest `code` 与 `dist` 两个 project

**Target Platform**: DSH 宿主行与预设子行

**Project Type**: DSH 插件包

**Scale/Scope**: 新增 2 个预设子行模块，删除 1 个宿主行；修改约 12 个共享文件

## Constitution Check

| 原则 | 结论 | 依据 |
| --- | --- | --- |
| I 宿主依赖版本 | 通过 | 不新增 `@deepseek-ai/*` 依赖 |
| II 测试同步 | 通过 | lite 声明、三段、send_message 与 standard 不变均有测试 |
| III 文档结构 | 通过 | README 写简洁模式；how-it-works 写预设与子行；known-risks 删除标准模式叠加条目 |
| IV 质量门禁 | 通过 | 每阶段收尾 `pnpm format && pnpm check` |
| V 公开引用 | 通过 | 文档只引用仓库内路径与公网 URL |

**设计后复核**: 通过。

**Complexity Tracking**: 无偏离。

## Project Structure

```text
specs/035-lite-preset/
├── plan.md
├── spec.md
├── contracts/lite-preset.md
├── quickstart.md
├── checklists/requirements.md
└── tasks.md

src/
├── codex-behavior/      # 保留：三段提示词
├── lite-send-message/   # 新增：send_message 与身份上下文
└── standard-codex/      # 删除

tests/
├── codex-behavior.test.ts
├── lite-send-message.test.ts
├── lite-preset.test.ts
└── standard-codex*.test.ts  # 删除
```

## Implementation Order

1. **撤销与 lite**：删除 `standard-codex`；新增 `lite-send-message`；补 `preset-lite`；登记入口、导出与补丁。
2. **测试**：新增 lite 与 send_message 测试，更新产物、打包与元数据断言。
3. **文档**：README、how-it-works、development、known-risks、locale、CHANGELOG。
4. **验证与发布**：构建；lite 与 standard 真机对照；PR、CI、合并、release。

## Verification

- `pnpm check`、`pnpm build`。
- lite：预设贡献 16 个工具；系统提示词三段各一次、顺序正确、无模型名。
- standard：与无本包 profile 的系统提示词逐字一致。

## Risks

- lite 模块清单随宿主升级漂移。缓解：声明测试固定清单，升级时人工核对官方 standard。
- `lite-send-message` 复制官方工具语义，宿主改动时需同步。缓解：测试固定参数、输出与调用映射。
- standard 基线对照依赖 mock 模型与相同工作区，运行时上下文不入系统提示词。