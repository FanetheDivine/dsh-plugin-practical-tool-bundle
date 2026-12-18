# Quickstart: Markdown 渲染态跨行内代码选中文本可引用

**Feature**: `075-quote-inline-code` | **Date**: 2026-12-18

## 前置条件

- 已安装依赖：`pnpm install`。
- 在仓库 worktree 根目录执行命令。

## 自动化验证

```sh
pnpm format && pnpm check
```

预期：

- `tests/client-sidebar-text-quote.test.ts` 全部通过。
- 新增反查用例通过：跨行内代码选区、行内代码内字面符号、类链接文本、多反引号代码、普通正文词内下划线与多候选消歧。
- 类型检查、lint 与构建检查通过。

仅运行相关单测：

```sh
pnpm vitest run tests/client-sidebar-text-quote.test.ts
```

## 手工验证场景

1. 在 DSH 中打开 `.dsh/skills/speckit-worktree-create/SKILL.md`，切至 Markdown 渲染预览。
2. 选中 `y to WORKTREE_PATH if`（跨普通正文与行内代码 `WORKTREE_PATH`）→ 选区附近出现「引用文本」浮窗。
3. 点击浮窗 → 输入框插入引用芯片，发送文本指向源码第 74 行包含 `` `WORKTREE_PATH` `` 的连续区间。
4. 点击芯片 → 打开源码并选中对应范围。
5. 选中普通正文 `he branch an` → 仍正常出现浮窗与插入芯片。
6. 编辑文件产生未保存修改后再次选中文本 → 不出现浮窗。
