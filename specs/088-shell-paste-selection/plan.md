# Implementation Plan: 侧栏 Shell 卡片粘贴后清除内容选中态

**Branch**: `fix/088-shell-paste-selection` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/088-shell-paste-selection/spec.md`

**Status**: Approved

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-22

- [User Authorization] 用户确认继续并授权自行推进规划、实施与隔离实机验证。
- [Exploration] 已在隔离实机 DSH `0.3.0-rc.2` 中验证：原生 `paste` 后派发空 `ClipboardEvent('paste')` 可立即清除 Git Bash 单行与多行粘贴的活动选区高亮，多行文本仍保持命令缓冲区单次插入语义，`cmd.exe` 不产生额外可见输出。

## Review Record

- 2026-12-22 | Decision: Approved | Scope: current full document | Open items: none | Risks: 依赖 `@xterm/xterm` 对空 `paste` 事件与括号粘贴模式的处理契约，以及 DSH 终端模型忽略空 `onData` 的行为；宿主升级后按隔离实机场景回归

## Summary

修复右侧栏 Shell 卡片 `Ctrl+V` 粘贴后内容保持选中高亮的问题。`terminal-shortcuts.ts` 保留原生 `paste` 优先与剪贴板回退，观测原生粘贴是否发生，并通过纯函数 `planTerminalPasteCompletion` 规划粘贴完成步骤：原生粘贴已发生时只派发空 `paste` 事件，未发生且剪贴板有文本时先派发文本 `paste` 再派发空 `paste`。空 `paste` 由 xterm 按当前括号粘贴模式自门控，仅在启用括号粘贴的终端发送空括号帧以清除 readline 活动选区，同时清空隐藏输入框残留文本。同步更新归属文档、功能行元数据、README 与 CHANGELOG，并补齐纯函数单测与四重隔离实机验证。

## Technical Context

**Language/Version**: TypeScript (ESM, Node.js >= 24.9.0, strict mode)

**Primary Dependencies**: 无新增依赖；沿用 `@deepseek-ai/cordis` 与宿主 `@xterm/xterm` 6.x DOM 契约

**Storage**: N/A

**Testing**: `vitest`（`pnpm test:code` 纯函数单测 + `pnpm test:dist` 产物校验）与 Playwright 四重隔离实机测试

**Target Platform**: DSH Web（Chrome/Chromium）与 DSH Desktop（Electron），跨 Windows / Linux / macOS

**Project Type**: DSH 插件包（后端 Cordis 插件 + 客户端按需加载分包）

**Performance Goals**: 粘贴完成仅新增一次同轮宏任务定时器与最多两次 DOM 事件派发，非粘贴快捷键零新增开销

**Constraints**: 不修改宿主源码与用户 shell 配置；遵循宪章原则 II 纯函数单测与四重隔离实机验证；遵循原则 III 单源文档同步；遵循原则 V 公开引用

**Scale/Scope**: 修改 `src/client/sidebar-file-tools/terminal-shortcuts.ts` 与 `tests/client-terminal-shortcuts.test.ts`，同步 6 处现行文档/元数据

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查项 | 结果 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | 是否新增或变动 `@deepseek-ai/*` 依赖版本 | PASS | 无依赖变更，保持全部 `0.3.0-rc.2` 锁定一致 |
| II. 测试原则 - 范围 | 代码变更同步测试，不测静态文案/README/CSS 字面值 | PASS | 仅扩展 `tests/client-terminal-shortcuts.test.ts` 覆盖粘贴完成计划纯函数，不测试文档或事件细节 |
| II. 测试原则 - 单元测试 | 纯 Node 环境测试纯逻辑函数，覆盖空值、非法输入、冲突与错误分支 | PASS | 见下方「纯函数边界测试清单」 |
| II. 测试原则 - 确定性 | 脱离宿主机环境确定性运行，清理临时状态 | PASS | 计划函数为无副作用纯函数 |
| II. 测试原则 - 实机验证 | 涉及前端交互，执行四重隔离实机测试 | PASS | 见下方「隔离实机验证场景清单」与 [quickstart.md](./quickstart.md) |
| II. 测试原则 - 发布回归 | `package-pack` 与产物新鲜度校验通过 | PASS | 纳入 `pnpm format && pnpm run full-check` |
| III. 文档结构 | 同步 README、行元数据、`docs/`、CHANGELOG 与注释 | PASS | 任务清单包含对应归属文件 |
| IV. 质量门禁 | 交付前通过 `pnpm format && pnpm run full-check` | PASS | 纳入收尾阶段强制任务 |
| V. 公开引用 | 跟踪文件无本机绝对路径或私有链接 | PASS | 仅使用仓库内相对路径与公开宿主包名 |
| VI. 前端 UI 风格 | 不新增自绘视觉控件 | PASS | 仅调整粘贴完成后的终端输入状态 |
| VII. 脚本输出克制 | 涉及脚本时满足非 TTY 克制输出 | PASS | 不修改仓库脚本 |

### 纯函数边界测试清单（`tests/client-terminal-shortcuts.test.ts`）

1. `planTerminalPasteCompletion({ nativePasteSeen, clipboardText, targetReady })`:
   - `targetReady: false`：无论原生粘贴与剪贴板状态如何均返回空列表。
   - `nativePasteSeen: true`：返回 `['clear-selection-highlight']`，不包含重复写入。
   - `nativePasteSeen: false` 且 `clipboardText` 为非空字符串（单行、多行、仅空白）：返回 `['paste-clipboard', 'clear-selection-highlight']`。
   - `nativePasteSeen: false` 且 `clipboardText` 为 `null`、`''`：返回空列表。

### 隔离实机验证场景清单（四重隔离 DSH `0.3.0-rc.2`）

1. Git Bash 单行粘贴：`Ctrl+V` 后文本单次出现、无 `^V`、无选中高亮，连续键入不重复。
2. Git Bash 多行粘贴：`Ctrl+V` 后多行插入当前命令缓冲区且不执行、无选中高亮，回车后按行执行。
3. `cmd.exe` 与 Windows PowerShell：`Ctrl+V` 后文本单次粘贴，无转义序列、控制字符或高亮。
4. 只读/退出态复制与粘贴抑制、非终端区域粘贴、停用功能行恢复、控制台零报错。

## Project Structure

### Documentation (this feature)

```text
specs/088-shell-paste-selection/
├── spec.md              # 规格文档（Approved）
├── checklists/
│   └── requirements.md  # 需求质量检查清单
├── research.md          # 调研与 Phase 0 技术决策
├── data-model.md        # 粘贴完成计划实体与状态转换
├── quickstart.md        # 本地与隔离实机验证指南
├── plan.md              # 本实现计划（Approved）
└── tasks.md             # 实施任务清单
```

### Source Code (repository root)

```text
src/
└── client/
    └── sidebar-file-tools/
        └── terminal-shortcuts.ts       # 新增粘贴完成计划纯函数与空粘贴清理流程

tests/
└── client-terminal-shortcuts.test.ts   # 扩展粘贴完成计划边界单测

rows/
└── sidebar-file-tools/
    └── locale/
        ├── zh.json                     # 描述补充粘贴后保持普通输入状态
        └── en.json                     # 描述补充粘贴后保持普通输入状态

README.md                                 # Shell 卡片说明补充粘贴后普通文本状态
docs/
├── how-it-works.md                       # 更新 Shell 快捷键粘贴完成机制说明
└── known-risks.md                        # 记录空粘贴与括号粘贴模式契约风险
CHANGELOG.md                              # 新增修复条目
```

**Structure Decision**: 沿用 `sidebar-file-tools` 功能行按需客户端分包，改动收敛在 `terminal-shortcuts.ts` 的粘贴完成流程与对应纯函数单测，不新增模块、功能行或依赖。

## Complexity Tracking

无宪章偏离项。
