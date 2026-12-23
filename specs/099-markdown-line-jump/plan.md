# Implementation Plan: Markdown 文件行号跳转高亮修复与提示词标签标识

**Branch**: `fix/099-markdown-line-jump` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Summary

修复「侧栏能力增强」在点击对话区带行号 Markdown 文件链接后无法正确滚动定位与高亮目标行的三处缺陷（补齐基于宿主 `--dsw-alias-interactive-bg-hover-accent` 令牌的 2 秒渐隐高亮样式、抽出纯函数行导航协调器等待正文加载完成后定位、接入 `tab.navigation.revision` 支持同行重复触发并防止切换 Tab 误闪），并同步更新简洁模式 `codex:communication` 提示词的文件引用标签示例与技术文档。

## Technical Context

**Language/Version**: TypeScript 5.x (ESM), Node.js 22+

**Primary Dependencies**: `@codemirror/state`, `@codemirror/view`, `@deepseek-ai/dsh-client-ui-primitives`, React 19（宿主共享）

**Storage**: 模块级内存 Map（`LineNavigationTracker`，随插件卸载清空）

**Testing**: Vitest（`pnpm test:code` 纯 Node 单测、`pnpm test:dist` 产物校验）、隔离实机 DSH 端到端验证

**Target Platform**: DSH 桌面端与 Web 客户端（Chrome / Electron）

**Performance Goals**: 定位与高亮无额外网络请求、无强制同步布局回流，2 秒动画结束后自动释放行装饰

**Constraints**: 严格遵循宿主 `sidebar.right.tab.document` 槽位与 `loading: 'renderer'` 契约；不改变 `codex-behavior` 提示词词数预算（`500 < words <= 700`）

**Scale/Scope**: 涉及 `sidebar-file-tools` 前端编辑器、行导航纯逻辑模块、`codex-behavior` 提示词与对应单元测试及技术文档

## Constitution Check

*GATE: Checked before Phase 0 and re-checked after Phase 1 design.*

- **原则 I（宿主依赖版本）**：PASS — 本次变更不新增或修改任何 npm 依赖版本。
- **原则 II（测试原则）**：PASS — 逐条核对五项条款：
  1. **范围**：同步新增行导航协调纯逻辑测试 `tests/client-sidebar-line-navigation.test.ts`，维护 `tests/codex-behavior.test.ts`，不测试 CSS 字面值、提示词原文或文档文本。
  2. **单元测试**：全部单测在纯 Node 环境下针对 `line-navigation.ts` 纯函数与状态机编写，覆盖正常输入、空值、非法行号、越界行号、重复 `revision`、递增 `revision` 同行重触发、未加载等待、加载失败结算、退出草稿预览态与无 `revision` 降级分支；不使用假 DOM 或自指 mock。
  3. **确定性**：测试不依赖真实时钟、宿主软件或本机路径，每条用例独立构造并清理状态。
  4. **实机验证**：涉及前端 UI、DOM 与宿主导航交互，绑定隔离实机测试任务（见下方隔离实机场景与 `quickstart.md`），满足独立 DSH 包、独立 `DSH_HOME`、独立 profile 与仓外 workspace 四项隔离约束。
  5. **发布回归**：通过 `pnpm format && pnpm run full-check` 回归构建与打包产物新鲜度。
- **原则 III（文档结构）**：PASS — 按归属更新 `docs/how-it-works.md`（机制说明）与 `docs/development.md`（测试文件地图），不跨文档复述。
- **原则 IV（质量门禁）**：PASS — 交付前执行 `pnpm format && pnpm run full-check` 并确保退出码为 0。
- **原则 V（公开引用）**：PASS — 所有代码、文档、测试与 `specs/` 仅使用仓库内相对路径或占位路径。
- **原则 VI（前端 UI 风格）**：PASS — 高亮样式直接复用宿主 `--dsw-alias-interactive-bg-hover-accent` 主题令牌与 2 秒 `ease-in` 渐隐曲线，与宿主原版 `SourceBody.module.css` 一致。
- **原则 VII（脚本输出克制）**：PASS — 本次变更不修改仓库脚本或 skill 命令脚本。

### 函数边界清单（Unit Test Targets）

| 模块 | 函数 / 类 | 输入边界与测试断言 |
| --- | --- | --- |
| `src/client/sidebar-file-tools/line-navigation.ts` | `normalizeNavigationLine(raw)` | 正整数、小数截断、0、负数、`NaN`、`Infinity`、非安全整数、非数字、`undefined` / `null` |
| `src/client/sidebar-file-tools/line-navigation.ts` | `clampLineNumber(line, totalLines)` | 有效范围内、小于 1、超过总行数、小数、总行数 <= 0 |
| `src/client/sidebar-file-tools/line-navigation.ts` | `resolveNavigationKey(tabId, resourceAddress)` | 有效 `tabId`、空串/空白 `tabId`、`undefined` 回退地址 |
| `src/client/sidebar-file-tools/line-navigation.ts` | `LineNavigationTracker.plan / commit / clear / reset` | 未加载等待 -> 加载后 `reveal` -> `commit` 后同 `revision` 返回 `noop`；递增 `revision` 同行重新 `reveal`；非法行号立即 `settle`；加载失败 `settle`；`previewDraft: true` 先返回 `exit-preview` 不提前 `commit`；无 `revision` 降级按行号去重；多 Tab 键隔离与 `clear`/`reset` 复位 |

### 隔离实机场景（Real-Device: DSH）

1. **首次打开未缓存文件跳转并高亮**：点击对话区带 `#L<n>-L<m>` 片段的 Markdown 文件链接，验证右侧栏以可编辑视图打开文件、等待加载完成后滚动使第 `<n>` 行进入视口、目标 `.cm-line` 具有 `data-textpreview-mark="<n>"` 且存在激活的 `dsh-sft-reveal-line-*` CSS 动画，约 2 秒后标记自动清除。
2. **已打开文件重复点击相同/不同行号**：手动将编辑器滚动远离目标行，再次点击相同行号与不同行号的链接，验证均复用已有 Tab、重新滚动至目标行并重新触发渐隐高亮动画（含 2 秒内连续点击同一行号切换动画相位）。
3. **切换 Tab 返回不误闪**：切换到另一 Tab 再切回该文件，验证不触发新的行高亮标记与重复跳转。

## Project Structure

### Documentation (this feature)

```text
specs/099-markdown-line-jump/
├── spec.md
├── research.md
├── plan.md
├── data-model.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── client/
│   └── sidebar-file-tools/
│       ├── line-navigation.ts       # 新增：行导航协调纯逻辑模块
│       ├── editable-document.tsx    # 修改：高亮 CSS、接入 revision 与加载就绪后定位
│       ├── editor-engine.ts         # 修改：高亮相位交替重启与钳制复用
│       └── index.tsx                # 修改：插件卸载时重置行导航跟踪器
└── codex-behavior/
    └── prompts.ts                   # 修改：COMMUNICATION 文件引用标签示例增加 :行号

tests/
├── client-sidebar-line-navigation.test.ts  # 新增：行导航纯逻辑单测
└── codex-behavior.test.ts                  # 回归：五段提示词结构与预算测试

docs/
├── how-it-works.md                  # 更新：行号跳转高亮与提示词规则说明
└── development.md                   # 更新：新增单测文件索引
```

**Structure Decision**: 延续仓库现有 `src/client/sidebar-file-tools/` 单职责纯逻辑模块拆分模式（与 `selection-info.ts`、`line-diff.ts`、`text-quote-format.ts` 一致），前端纯函数集中在 `line-navigation.ts`，React 装配与样式保留在 `editable-document.tsx`，CodeMirror 装饰保留在 `editor-engine.ts`。

## Complexity Tracking

无宪章偏离项。
