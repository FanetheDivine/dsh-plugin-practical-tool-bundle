# Implementation Plan: 右侧栏 Shell 卡片复制保留选区与粘贴/撤销连按

**Branch**: `feat/093-shell-copy-repeat` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/093-shell-copy-repeat/spec.md`

**Status**: Draft

## Summary

在 `sidebar-file-tools` 功能行的 Shell 卡片快捷键增强中完成两处调整：复制快捷键写入剪贴板后保留终端选区；粘贴与撤销/重做快捷键不再抑制 `repeat` 按键，连续撤销/重做通过记录预期命令快照的顺序差分计算避免屏幕回显滞后导致误删。

## Technical Context

**Language/Version**: TypeScript (ESM, Node.js >= 24.9.0, strict mode)

**Primary Dependencies**: 无新增依赖；沿用 `@xterm/xterm` 6.0.0 `DomRenderer` DOM 契约

**Storage**: N/A（按 `.xterm` 实例 `WeakMap` 维护内存状态）

**Testing**: `vitest` 纯 Node 单元测试（`pnpm test:code`）、产物测试（`pnpm test:dist`）与四重隔离实机验证

**Target Platform**: DSH Web（Chromium）与 DSH Desktop（Electron），Windows / Linux / macOS

**Project Type**: DSH 插件包前端按需分包

**Performance Goals**: 快捷键处理仅命中终端卡片目标按键时读取视口行；每次连续撤销仅追加同步差分步骤，不新增轮询定时器

**Constraints**: 不修改宿主源码与 shell 配置；遵循宪章原则 II 纯函数单测与实机验证、原则 III 文档单源同步、原则 V 公开引用

**Scale/Scope**: 更新 `terminal-input-model.ts`、`terminal-shortcuts.ts`、`tests/client-terminal-shortcuts.test.ts` 及 README、功能行双语元数据、`docs/how-it-works.md`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查项 | 结果 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | 是否新增或变动 `@deepseek-ai/*` 依赖版本 | PASS | 无依赖变更 |
| II. 测试原则 - 范围 | 代码变更同步测试，不测静态文案 | PASS | 更新 `tests/client-terminal-shortcuts.test.ts` 纯逻辑用例 |
| II. 测试原则 - 单元测试 | 纯 Node 环境覆盖正常、边界、错误分支 | PASS | 覆盖复制决策、粘贴重复、连续撤销预期推进与失效 |
| II. 测试原则 - 确定性 | 脱离宿主环境确定性运行 | PASS | `TerminalUndoDispatcher` 为无 DOM 纯逻辑类 |
| II. 测试原则 - 实机验证 | 涉及前端交互执行四重隔离实机测试 | PASS | 见 [quickstart.md](./quickstart.md) |
| II. 测试原则 - 发布回归 | 全量产物新鲜度校验通过 | PASS | 纳入 `pnpm format && pnpm run full-check` |
| III. 文档结构 | 同步用户文档、元数据、机制文档与注释 | PASS | 更新 README、locale、how-it-works 与文件/函数注释 |
| IV. 质量门禁 | 交付前通过 `pnpm format && pnpm run full-check` | PASS | 纳入终验阶段 |
| V. 公开引用 | 跟踪文件无本机绝对路径或私有链接 | PASS | 仅使用仓库内相对路径 |
| VI. 前端 UI 风格 | 不新增自绘视觉控件 | PASS | 沿用宿主终端选区与交互 |
| VII. 脚本输出克制 | 不修改脚本 | PASS | 不涉及脚本改动 |

## Project Structure

### Documentation (this feature)

```text
specs/093-shell-copy-repeat/
├── spec.md
├── research.md
├── data-model.md
├── quickstart.md
├── plan.md
└── tasks.md
```

### Source Code (repository root)

```text
src/client/sidebar-file-tools/
├── terminal-input-model.ts     # 新增 TerminalUndoDispatcher 预期快照推进
└── terminal-shortcuts.ts       # 移除复制清选区与粘贴/撤销 repeat 抑制，接入预期快照

tests/
└── client-terminal-shortcuts.test.ts

README.md
docs/how-it-works.md
rows/sidebar-file-tools/locale/zh.json
rows/sidebar-file-tools/locale/en.json
```

**Structure Decision**: 延续现有 `sidebar-file-tools` 前端分包内的终端纯逻辑与 DOM 控制器分离结构。

## Complexity Tracking

无宪章违规项。
