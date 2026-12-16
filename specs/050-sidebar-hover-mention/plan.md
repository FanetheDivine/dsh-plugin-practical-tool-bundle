# Implementation Plan: 右侧文件树悬停 @ 添加到对话

**Branch**: `feat/050-sidebar-hover-mention` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/050-sidebar-hover-mention/spec.md`

**Status**: Waived

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-16

- [P-001] 能力归属：纳入现有默认启用的「右侧文件栏增强」前端子插件，随该行启停，不新增功能行、路由或配置项。
- [P-002] 行按钮注入方式：复用现有 DOM 增强模式，通过 `MutationObserver` 在宿主文件树 `li[data-files-entry="file"|"directory"][data-files-path]` 行容器末尾追加独立按钮，不替换宿主 `sidebar.files.tree` Factory。
- [P-003] 会话归属：优先读取行所属 `[data-sidebar-right-session]` 的会话 id，缺失时回退 `ctx.sidebarRight.mounted`；点击时按该会话解析输入框。
- [P-004] 引用结果：完全复用宿主原生「添加到对话」写入路径，通过 `ctx.sessions.binding(sessionId)`、`ctx.conversation.input.for(binding.ctx)`、`canInsertReferences()`、`addReferences()` 与 `focus()` 插入宿主引用芯片；不调用或修改宿主右键菜单。
- [P-005] 引用拼写：在客户端内实现与宿主 `formatFileMention` 一致的 `@` 提及规则，文件与文件夹均使用绝对路径，文件夹补结尾 `/`，含空白时使用闭合引号；含引号或控制字符时拒绝写入并提示。
- [P-006] 按钮呈现：采用 Better Sidebar 行末 `@` 文本按钮，中英文共用 `@` 文案，提示与无按钮文案来自前端字典；按钮常驻 DOM 保留宽度，仅通过行悬停 CSS 显示，按钮悬停仅改变文字颜色，不处理键盘与触屏常显。
- [P-007] 不可用态：悬停进入行与点击时调用 `canInsertReferences()` 并同步按钮禁用态与提示；宿主拒绝插入时保持草稿不变并通过输入框提示反馈。

## Review Record

- 2026-12-16 | Decision: Waived | Scope: current full document | Open items: none | Risks: 依赖宿主文件树 DOM 属性、`data-sidebar-right-session` 会话标记、`ctx.sessions.binding` 与 `ctx.conversation.input` 引用接口，宿主升级需同步核对；DOM 注入按钮在宿主行重渲染时依赖 `MutationObserver` 重新挂载 — 用户确认规格并要求后续自行推进、实机测试并保留现场供人工确认，按宪章 Governance 豁免计划审查。

## Summary

在「右侧文件栏增强」功能行内，为宿主右侧文件树的文件和文件夹行增加仅在鼠标悬停时显示的行末 `@` 按钮。点击按钮产生与 DSH 原生右键「添加到对话」一致的结果：在所属会话输入框的当前光标处插入宿主引用芯片，不替换选区、不发送消息并聚焦输入框。原生右键菜单、光标处插入与已有文件树交互保持不变，功能行停用后完全清理注入元素与监听。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js `>=24.9.0`，浏览器闭包产物由 tsdown 内联

**Primary Dependencies**: 无新增依赖；复用现有 `@deepseek-ai/cordis` 与前端 `ctx` 动态读取宿主 `sessions`、`conversation`、`sidebarRight` 服务

**Storage**: 无新增持久化数据

**Testing**: Vitest 单元测试、Biome、TypeScript、`pnpm build` 产物测试、真实 DSH 实例浏览器端到端验证

**Target Platform**: DSH Web 客户端与桌面端 `@deepseek-ai/dsh@0.3.0-rc.2`

**Project Type**: DSH 插件包内前端功能增强

**Performance Goals**: 文件树节点变更后按钮补齐在 1 个 MutationObserver 回调周期内完成；点击插入在 200 毫秒内完成；悬停显示无布局跳动

**Constraints**:
- 按钮仅在鼠标悬停行时显示，不增加键盘聚焦或触屏常显逻辑
- 不新增路由、功能行或 `@deepseek-ai/*` 依赖
- 全部跟踪文件只包含公网 URL 与仓库内路径

**Scale/Scope**: 仅改动 `src/client/sidebar-file-tools/`、`src/client/locales.ts`、相关测试、目标行元数据与文档

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查项 | 结果 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | 不新增或变更 `@deepseek-ai/*` 依赖 | PASS | 通过宿主 `ctx` 动态读取服务，提及规则内联实现 |
| II. 测试同步 | 新增前端单测并做真实宿主端到端验证 | PASS | 新增悬停按钮控制器、提及拼写、引用写入、禁用态与卸载测试；实机验证悬停按钮与原生右键共存 |
| III. 文档结构 | 同步 README、行元数据、前端字典、how-it-works、known-risks 与注释 | PASS | 用户可见能力写入 README 与行元数据；机制与风险写入对应 docs |
| IV. 质量门禁 | 变更后执行 `pnpm format && pnpm check`，实机前执行 `pnpm build` | PASS | 每阶段提交前运行检查，最终构建后实机验证 |
| V. 公开引用 | 跟踪文件不含本机路径或私有 URL | PASS | 规格、代码与文档仅使用仓库内路径或占位符；实机 profile 位于仓库外 |

*Phase 1 设计完成后复核：全部五条原则继续 PASS。*

## Project Structure

### Documentation (this feature)

```text
specs/050-sidebar-hover-mention/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── tasks.md
```

`contracts/` 省略：本功能仅在浏览器内增强宿主文件树与调用已有会话服务，不新增 HTTP 路由或跨包数据契约。

### Source Code (repository root)

```text
src/client/sidebar-file-tools/
├── hover-mention.ts        # 行末 @ 按钮注入、悬停样式、点击写入与清理
├── index.tsx               # 装配 hover-mention 控制器
└── hidden-files.ts         # 现有文件树 DOM 增强的参照实现

src/client/locales.ts       # 中英文 @ 按钮、提示与失败文案
rows/sidebar-file-tools/locale/{zh,en}.json
README.md
docs/how-it-works.md
docs/known-risks.md
tests/client-sidebar-file-tools.test.ts 或独立 hover-mention 测试文件
```

**Structure Decision**: 沿用现有 `sidebar-file-tools` 前端子插件与 DOM 增强结构，新增独立 `hover-mention.ts` 并在 `installSidebarFileTools` 中通过 `ctx.effect` 挂载与卸载。

## Complexity Tracking

> 无宪章偏离项。

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| 无 | — | — |
