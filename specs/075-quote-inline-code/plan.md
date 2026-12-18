# Implementation Plan: Markdown 渲染态跨行内代码选中文本可引用

**Branch**: `fix/075-quote-inline-code` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/075-quote-inline-code/spec.md`

**Status**: Approved

## Open Decisions

无。修复范围与实现选型已由既有代码、规格与用户报告收敛确定。

## Clarifications

### Session 2026-12-18

- [D-001] Q: 反查 Markdown 渲染文本时，字面符号保留到什么范围？ -> A: 同时保留行内代码内字面符号与普通正文中不作为强调标记的符号。
- [Exploration] 复现输入为 `.dsh/skills/speckit-worktree-create/SKILL.md` 渲染预览选中 `y to WORKTREE_PATH if`，源码第 74 行为 `` - Change the session working directory to `WORKTREE_PATH` if you can; otherwise ensure every ``；`resolveMarkdownSourceRange` 返回 `undefined`。
- [Exploration] 根因在 `projectMarkdownVisibleText`：投影可见文本时无条件跳过 `` ` ``、`*`、`_`、`~`，行内代码中的 `WORKTREE_PATH` 被投影为 `WORKTREEPATH`，与渲染态选区文本不匹配。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 无新增风险；真实宿主选区交互待实机验收

## Summary

修正 `src/client/sidebar-file-tools/text-quote-format.ts` 中 Markdown 渲染文本到源码范围的反查投影逻辑：

1. 行内代码按 CommonMark 反引号运行长度识别并原样保留内容字符，包括 `_`、`*`、`~`、反引号与形如 `[label](url)` 的文本。
2. 普通正文只剥除真正成对的强调/删除线分隔符；词内下划线、未配对符号与转义字符保持字面。
3. 其余块级前缀跳过、空白折叠、链接标签保留、候选评分与行列换算保持现有行为。
4. 仅改动纯函数模块与对应单元测试，浮窗、芯片、跳转与文档均不改变。

## Technical Context

**Language/Version**: TypeScript 6 / ESM（Node >= 24.9.0）

**Primary Dependencies**: 无新增依赖，仅使用现有 `src/client/sidebar-file-tools/text-quote-format.ts`

**Storage**: N/A（纯函数投影与反查）

**Testing**: Vitest（`pnpm test:code`）+ Biome（`pnpm lint`）+ TypeScript（`pnpm typecheck`），合并前执行 `pnpm format && pnpm check`

**Target Platform**: DSH Web / Desktop 前端客户端（浏览器环境）

**Project Type**: DSH 插件包（浏览器前端 bundle）

**Performance Goals**: 单次投影 O(n)，选区变化时仍满足交互无明显延迟

**Constraints**: 保持 `resolveMarkdownSourceRange` 既有签名与返回结构；不输出仓库外路径；不新增宿主依赖

**Scale/Scope**: 仅涉及 `projectMarkdownVisibleText` 及其辅助函数与 `tests/client-sidebar-text-quote.test.ts`

## Constitution Check

*GATE: Checked pre-design and re-checked post-design.*

| 原则 | 检查结果 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不新增或变更任何 `@deepseek-ai/*` 依赖 |
| II. 测试同步 | PASS | 在现有引用单测中补充跨行内代码、行内代码字面符号、普通正文词内下划线与多候选消歧用例 |
| III. 文档结构 | PASS | 行为与 `docs/how-it-works.md`、`docs/known-risks.md` 既有描述一致，无需改文档 |
| IV. 质量门禁 | PASS | 实施后运行 `pnpm format && pnpm check` |
| V. 公开引用 | PASS | 全部跟踪文件只使用仓库内路径与复现文本 |
| VI. 前端 UI 风格 | PASS | 不改变浮窗与芯片的视觉与交互 |

## Project Structure

### Documentation (this feature)

```text
specs/075-quote-inline-code/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── tasks.md
└── checklists/
    └── requirements.md
```

### Source Code (repository root)

```text
src/client/sidebar-file-tools/
└── text-quote-format.ts              # 重写 projectMarkdownVisibleText：行内代码原样保留、强调分隔符按配对剥除

tests/
└── client-sidebar-text-quote.test.ts # 补充 Markdown 渲染文本反查回归用例
```

**Structure Decision**: 沿用既有 `sidebar-file-tools` 功能行目录与纯函数模块，修复集中在反查投影，不新增文件。

## Complexity Tracking

无宪章偏离项。
