# Implementation Plan: 编辑态注释快捷键在桌面端生效

**Branch**: `fix/070-ctrl-question-shortcut` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/070-ctrl-question-shortcut/spec.md`

**Status**: Waived

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-18

- 规格阶段已确认 `D-001`（只读与无注释语法静默消费不弹宿主弹窗）、`D-002`（编辑器内容区统一接管 `Ctrl/Cmd+/`、`Ctrl/Cmd+?`、`Ctrl/Cmd+Shift+/`）与 `D-003`（创建仅含「右侧文件栏增强」一行的本地测试插件并接入当前 desktop profile，由用户实际测试）。
- 用户指示「自行推进」，实现路径通过读取本地宿主快捷键源码与仓库现有分包结构收敛，无新增未决权衡。

## Review Record

- 2026-12-18 | Decision: Waived | Scope: current full document | Open items: none | Risks: 依赖宿主 `ctx.shortcuts` 服务的命令注册表与 `shortcuts.open` 命令内部结构；桌面端真实原生快捷键链路由用户在当前 desktop profile 的本地单功能插件中验收

## Summary

桌面端宿主在页面按键事件之前优先分发已注册的 `Mod+/` 并打开「快捷键」弹窗。修复让插件编辑器内容区参与宿主快捷键分发：当焦点位于插件代码编辑器正文内容区时，拦截宿主 `shortcuts.open` 命令（生效键位为 `Slash` 加主修饰键或主修饰键加 Shift），转交当前 CodeMirror 实例执行注释切换并消费按键；只读与无注释语法文件静默消费且不修改内容；焦点在编辑器外时保持宿主默认行为。停用或卸载插件时恢复宿主命令原始实现。交付时生成仅包含「右侧文件栏增强」一行的本地测试插件并接入当前 desktop profile。

## Technical Context

**Language/Version**: TypeScript 5.x（ESM，`tsdown` 与 `vitest`）

**Primary Dependencies**: `@deepseek-ai/cordis`、`@codemirror/view` 与 `@codemirror/commands`（现有依赖）；运行时对接宿主 `@deepseek-ai/dsh-client-shortcuts` 提供的 `ctx.shortcuts` 服务；不新增依赖

**Storage**: N/A

**Testing**: Vitest 新增 `tests/client-editor-shortcut-host.test.ts`；`pnpm format && pnpm check && pnpm build`；用户在当前 desktop profile 的本地单功能插件中实机验证

**Target Platform**: DSH 桌面端（Windows/macOS）与 Web 客户端（`@deepseek-ai/dsh@0.3.0-rc.2`）

**Project Type**: DSH 插件前端功能修复与本地测试插件交付

**Performance Goals**: 仅在 `ctx.shortcuts.catalog` 变化时同步宿主命令包装；每次快捷键按下只做一次 DOM 祖先查询与一次命令分发；不向页面注入额外监听器或 DOM 节点

**Constraints**: 不修改宿主包；不修改用户快捷键配置；不把 CodeMirror 加载进 `client.sidebar-file-tools.js` 主分包；保持 Web 端现有 `preventDefault` 优先级

**Scale/Scope**: 新增两个轻量前端桥接模块并改动编辑器挂载与子插件装配，同步单测、`docs/how-it-works.md`、`docs/known-risks.md`、`CHANGELOG.md` 与本地测试插件

## Constitution Check

- **I. 宿主依赖版本**：不新增或变更任何 `@deepseek-ai/*` 依赖，通过。
- **II. 测试同步（不可协商）**：新增单元测试覆盖编辑器桥接注册/注销、宿主命令包装与还原、编辑区内/外分支、非注释键位绑定不包装；桌面端原生路径交给用户通过本地单功能插件实机验证，通过。
- **III. 文档结构**：同步更新 `docs/how-it-works.md`（注释快捷键与宿主分发协作）、`docs/known-risks.md`（宿主快捷键内部接口依赖）、`CHANGELOG.md`；README 与行元数据现有「快捷键切换注释」描述保持准确，通过。
- **IV. 质量门禁**：实施后运行 `pnpm format && pnpm check` 与 `pnpm build`，通过。
- **V. 公开引用**：跟踪文件只含仓库内路径与公网 URL；本地测试插件路径只出现在运行命令与交付说明中，通过。
- **VI. 前端 UI 风格**：不新增或修改界面元素、文案与样式，通过。

## Project Structure

### Documentation (this feature)

```text
specs/070-ctrl-question-shortcut/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── tasks.md
└── checklists/requirements.md
```

### Source Code (repository root)

```text
src/client/sidebar-file-tools/
├── editor-shortcut-bridge.ts      # [NEW] 编辑器内容区与注释切换回调注册表
├── host-shortcut-bridge.ts        # [NEW] 宿主 shortcuts.open 命令包装与还原
├── editor-engine.ts               # 挂载/销毁时注册与注销注释切换回调
├── index.tsx                      # 注入宿主 shortcuts 服务并安装桥接
└── shared-entry.ts                # 导出编辑器桥接模块
tsdown.config.ts                   # 将编辑器桥接纳入 sft-shared 共享分包
tests/client-editor-shortcut-host.test.ts  # [NEW] 桥接与宿主命令包装单测
docs/how-it-works.md
docs/known-risks.md
CHANGELOG.md
```

**Structure Decision**: 编辑器实现位于按需加载的 `client.editor.js`，主分包不能静态引入 CodeMirror；通过 `client.sft-shared.js` 中的轻量桥接模块共享单例回调查找表，使主分包只依赖无 CodeMirror 的宿主命令集成模块。

## Complexity Tracking

无宪章偏离。
