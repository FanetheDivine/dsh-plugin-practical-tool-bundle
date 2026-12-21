# Implementation Plan: change_workdir 无变化提示

**Branch**: `fix/085-workdir-noop-response` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/085-workdir-noop-response/spec.md`

**Status**: Approved

## Open Decisions

无。

## Clarifications

### Session 2026-12-21

- [D-001] Q: 无变化文案的精确格式？ -> A: `You are still in <cwd>. The workspace root is <workspace>.`
- [D-002] Q: 无变化提示的触发范围？ -> A: 解析后的目标目录等于当前工作目录时一律返回新文案。
- [Exploration] `src/change-workdir/path.ts` 的 `resolveWorkspaceTarget` 已通过 `resolveRelativeBase` 把当前工作目录规范化为 `realpath` 并在非法或越出工作区时回退工作区根目录；将该规范路径作为 `currentPath` 随解析结果返回即可复用现有符号链接、大小写与路径分隔符处理。
- [Exploration] `src/change-workdir/index.ts` 在 `workingDirectory.set()` 后根据目标是否为工作区根目录选择文案；同一位置改为按 `targetPath === currentPath` 优先选择无变化文案。
- [Exploration] 本次仅改变后端工具返回消息，不涉及前端、DOM、宿主装载或前后端通信，无需隔离实机测试。

## Review Record

- 2026-12-21 | Decision: Approved | Scope: current full document | Open items: none | Risks: none

## Summary

扩展 `change_workdir` 的路径解析结果，携带当前工作目录的规范路径；工具执行时若解析目标等于当前目录，则返回 `You are still in <cwd>. The workspace root is <workspace>.`，否则保留既有的 `Working directory changed` 与 `Working directory reset to workspace root` 文案。同步更新单元测试、机制文档与 CHANGELOG。

## Technical Context

**Language/Version**: TypeScript（Node.js >= 24.9.0，ESM）

**Primary Dependencies**: `@deepseek-ai/dsh-llm`（`HarnessError`）、宿主 `workingDirectory` 服务；不新增依赖

**Storage**: 会话工作目录仍由宿主 `workingDirectory.set()` 持久化；无新增状态

**Testing**: Vitest（`tests/change-workdir.test.ts`），使用临时目录与模拟宿主服务

**Target Platform**: DeepSeek Harness 宿主后端工具

**Project Type**: DSH 插件包（宿主 ESM 模块）

**Performance Goals**: 复用一次已有的当前目录规范化结果，不增加额外文件系统探测

**Constraints**: 保持既有参数校验、路径解析、工作区边界校验与错误语义；不产生重复目录变更事件

**Scale/Scope**: 2 个源码文件、1 个测试文件、1 个机制文档与 CHANGELOG

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结果 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 不修改 `package.json` 与任何 `@deepseek-ai/*` 依赖版本 |
| II. 测试同步 | PASS | 更新 `tests/change-workdir.test.ts`，覆盖无变化提示、根目录无变化复位、等价绝对路径、实际切换与既有错误分支；不涉及前端、DOM、宿主装载或通信，无需隔离实机测试 |
| III. 文档结构 | PASS | 更新 `docs/how-it-works.md` 中 `change_workdir` 返回文案说明与 `CHANGELOG.md` 未发布条目 |
| IV. 质量门禁 | PASS | 实施后运行 `pnpm format && pnpm run full-check` |
| V. 公开引用 | PASS | 全部跟踪文件仅使用仓库内路径与占位路径 |
| VI. 前端 UI 风格 | PASS | 不涉及前端界面变更 |

Phase 1 设计复核：全部 6 项原则继续 PASS，无偏离项。

## Function Boundaries

| 函数 | 输入 | 输出 | 验证 |
| --- | --- | --- | --- |
| `resolveWorkspaceTarget` | `rawPath`、`workspaceRoot`、当前目录/fs/信号选项 | `{ targetPath, workspacePath, currentPath }` 规范绝对路径 | `tests/change-workdir.test.ts` 路径解析、越界与符号链接用例 |
| `formatUnchangedMessage` | `cwd`、`workspace` | `You are still in <cwd>. The workspace root is <workspace>.` | 单元测试断言精确字面量 |
| `createChangeWorkdirTool().execute` | 工具参数与调用上下文 | `{ message, cwd, workspace }` | 无变化、实际切换、根目录复位与错误分支用例 |

## Project Structure

### Documentation (this feature)

```text
specs/085-workdir-noop-response/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── change-workdir-message.md
├── checklists/
│   └── requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
src/change-workdir/
├── index.ts                         # 无变化文案选择与格式化
└── path.ts                          # 解析结果增加当前目录规范路径

tests/
└── change-workdir.test.ts           # 无变化提示与既有切换/复位/错误回归测试

docs/
└── how-it-works.md                  # 更新 change_workdir 返回文案说明

CHANGELOG.md                         # 补充未发布修复条目
```

**Structure Decision**: 沿用 `src/change-workdir/` 现有模块划分，在路径解析层提供规范当前目录，在工具执行层选择消息，避免重复解析与额外文件系统探测。

## Complexity Tracking

无宪章偏离项。
