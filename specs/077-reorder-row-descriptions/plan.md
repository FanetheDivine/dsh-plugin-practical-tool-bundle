# Implementation Plan: 按 README 调整功能行顺序

**Branch**: `feat/077-reorder-row-descriptions` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/077-reorder-row-descriptions/spec.md`

**Status**: Approved

## Open Decisions

无未决问题。

## Clarifications

### Session 2026-12-19

- 用户确认按 `spec.md` 自行推进实施；仅调整 `cordis.patch.yml` 行顺序与 `tests/metadata.test.ts` 顺序断言，保留 `README.md` 修改，不改动任何行标题、描述或业务代码。

## Review Record

- 2026-12-19 | Decision: Approved | Scope: current full document | Open items: none | Risks: none

## Summary

将 `cordis.patch.yml` 中 `- insert:` 的 `agent-tools` 功能行移动到 `official-features` 之后、`sidebar-file-tools` 之前，使功能行顺序与用户修改后的 `README.md` 一致，并同步更新 `tests/metadata.test.ts` 的行顺序断言，随后运行 `pnpm format && pnpm run full-check` 完成构建与测试并热更新运行中的实机 GUI。

## Technical Context

**Language/Version**: YAML + TypeScript (Node.js >= 24.9.0)

**Primary Dependencies**: `yaml`, `vitest`, `tsdown`, `biome`

**Storage**: N/A

**Testing**: `vitest`（`tests/metadata.test.ts` 及全量 `pnpm run full-check`）

**Target Platform**: DSH Web Host (`cordis.patch.yml` 插件包清单)

**Project Type**: DSH 插件包

**Constraints**: 保留用户 `README.md` 改动；不改动 `rows/*/locale/*.json`、`locale/*.json` 与任何源码模块

**Scale/Scope**: 修改 2 个文件，保留 `README.md`

## Constitution Check

- **I. 宿主依赖版本**: 不涉及依赖调整，通过。
- **II. 测试同步**: 同步更新 `tests/metadata.test.ts` 行顺序断言并执行 `full-check` 与实机验证，通过。
- **III. 文档结构**: 保留用户修改的 `README.md`；不改 `docs/` 归属文档；合并/推送阶段按常规补全 `CHANGELOG.md`，通过。
- **V. 发布前检查**: 不引入任何本机路径或凭据，通过。
- **VI. 前端 UI 风格**: 不涉及前端 UI 组件改动，通过。

## Project Structure

### Documentation (this feature)

```text
specs/077-reorder-row-descriptions/
├── spec.md
├── checklists/requirements.md
├── research.md
├── quickstart.md
├── plan.md
└── tasks.md
```

### Source Code (repository root)

```text
README.md               # 用户已调整，保留现状
cordis.patch.yml        # 调整 - insert: 中 agent-tools 顺序
tests/metadata.test.ts  # 同步行顺序断言
```
