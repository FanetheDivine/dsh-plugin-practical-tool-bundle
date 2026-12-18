# Implementation Plan: 路径栏按会话当前工作目录解析跳转

**Branch**: `fix/064-path-bar-session-cwd` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/064-path-bar-session-cwd/spec.md`

**Status**: Approved

## Open Decisions

无。

## Clarifications

### Session 2026-12-18

- [D-001] Q: 修复范围是否统一覆盖插件的全部会话目录读取？ -> A: 在 `sidebar-file-tools/session-cwd.ts` 提供统一读取函数，按宿主 `workingDirectory` 投影优先、初始 `cwd` 回退的顺序解析，并替换路径栏、右键菜单、快捷键、目录浏览与文本引用中的现有读取。

## Review Record

- 2026-12-18 | Decision: Approved | Scope: current full document | Open items: none | Risks: 读取宿主内部会话快照字段，宿主投影结构变化时依赖回退路径

## Summary

在 `sidebar-file-tools` 新增会话目录读取模块，按宿主 `sessionDirectory` 相同口径读取 `workingDirectory` 投影：先读会话绑定的实时投影，再读会话列表 `projectionsBySession` 与 `byId.projectionValues`，最后回退 `byId.cwd`。路径栏跳转、文件操作桥接、目录浏览与文本引用统一改用该模块。

## Technical Context

**Language/Version**: TypeScript 6.0.3，Node 24，浏览器前端

**Primary Dependencies**: `@deepseek-ai/cordis`、`@deepseek-ai/dsh-client-ui-primitives`、宿主 `sessions` 服务客户端接口

**Storage**: 内存读取宿主会话列表快照与绑定投影

**Testing**: Vitest `tests/client-sidebar-file-ops.test.ts`、`tests/client-sidebar-file-tools.test.ts`、`tests/client-sidebar-text-quote.test.ts`

**Target Platform**: DSH Web / Desktop（Windows、macOS、Linux）

**Project Type**: DSH 插件前端模块

**Performance Goals**: 路径栏提交与根目录判断保持同步读取，不额外发起网络请求

**Constraints**: 不新增宿主包依赖；保持现有回退与静默处理

**Scale/Scope**: 1 个新增读取模块，改动 4 个客户端文件与测试

## Constitution Check

- 原则 I 宿主依赖版本：不新增或修改 `@deepseek-ai/*` 依赖，通过。
- 原则 II 测试同步：同步补充投影优先、列表投影回退与初始 cwd 回退单测，通过。
- 原则 III 文档结构：不改变用户可见功能入口，仅修复行为缺陷；`CHANGELOG.md` 在推送前添加条目，通过。
- 原则 IV 质量门禁：完成后运行 `pnpm format && pnpm check`，通过。
- 原则 V 公开引用：文档仅使用仓库内路径，通过。
- 原则 VI 前端 UI 风格：不新增或修改界面组件，通过。

## Project Structure

### Documentation (this feature)

```text
specs/064-path-bar-session-cwd/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
src/client/sidebar-file-tools/
├── session-cwd.ts          # 新增：会话当前目录读取
├── index.tsx               # 替换 readSessionCwd
├── dir-browser-tab.tsx     # 会话列表选择器改读投影
├── text-quote-jump.ts      # 替换 resolveSessionCwd
└── context-menu.tsx        # 复用桥接 getSessionCwd
tests/
├── client-sidebar-file-ops.test.ts
├── client-sidebar-file-tools.test.ts
└── client-sidebar-text-quote.test.ts
```

**Structure Decision**: 复用现有 `sidebar-file-tools` 前端目录，新增单一读取模块避免多处重复解析逻辑。

## Complexity Tracking

无违反项。
