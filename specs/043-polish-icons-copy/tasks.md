---
description: "Task list for polishing icons and user-facing copy"
---

# Tasks: 优化插件图标与用户可见文本

**Input**: Design documents from `specs/043-polish-icons-copy/`
**Prerequisites**: `spec.md`, `plan.md`

## Phase 1: 图标重绘与视觉校验（US1）

**Purpose**: 统一重绘根包与全部 10 个功能行图标（含新增 `lite-preset` 图标）并优化侧栏扫帚图标

- [x] T001 [US1] 重绘根包 `icon.svg` 为 DSH 风格 `36×36` 渐变组合包图标
- [x] T002 [P] [US1] 重绘 `rows/sweeper/icon.svg`、`rows/reasoning-reset/icon.svg`、`rows/claude-skills/icon.svg`、`rows/restart/icon.svg`、`rows/mobile/icon.svg`
- [x] T003 [P] [US1] 重绘 `rows/official-features/icon.svg`、`rows/slim-tool-schema/icon.svg`、`rows/job-background-wait/icon.svg`、`rows/bash-instead-of-pwsh/icon.svg` 并新增 `rows/lite-preset/icon.svg`
- [x] T004 [US1] 优化 `src/client/sweeper.tsx` 中 `BroomIcon` 侧栏图标造型
- [x] T005 [US1] 用无头 Chrome 渲染浅色与深色主题图标对比网格截图并人工检查每个图标清晰度与统一性

## Phase 2: 用户可见文本精简与元数据补齐（US2）

**Purpose**: 精简全部用户可见文本，消除破折号与括号式解释，补齐 `lite-preset` 行元数据与导出

- [ ] T006 [P] [US2] 精简 `README.md`、`package.json`（含补齐 `./lite-preset/locale/*.json` 与 `./lite-preset/icon` 导出）及 `cordis.patch.yml` 的 `preset-lite.config.description`
- [ ] T007 [P] [US2] 精简 `locale/{zh,en}.json` 与全部 10 个 `rows/*/locale/{zh,en}.json`（含新增 `rows/lite-preset/locale/{zh,en}.json`）
- [ ] T008 [P] [US2] 精简 `src/client/locales.ts` 中英文前端字典，确保无破折号与括号补充
- [ ] T009 [US2] 更新 `docs/i18n.md` 中图标规范与行元数据说明

## Phase 3: 测试同步、质量门禁与真实宿主浏览器实测

**Purpose**: 补全测试断言、运行全量检查、在真实 DSH 宿主浏览器截图验证并记录实测报告与变更日志

- [ ] T010 [P] 更新 `tests/metadata.test.ts`（纳入 `lite-preset`、新增用户可见文本禁用破折号与括号断言）、`tests/package-pack.test.ts` 与 `tests/client-official-features.test.ts`
- [ ] T011 运行 `pnpm format && pnpm run full-check` 确认类型、lint、源码测试与产物测试全部通过
- [ ] T012 搭建隔离 DSH profile 运行 `real-device-test` 与浏览器实测，在 Plugins 页（中英文、浅深色主题）、新会话预设选择器与侧栏面板截图验收图标与文案，写入 `specs/043-polish-icons-copy/real-device-report.md` 并清理临时 profile
- [ ] T013 更新 `CHANGELOG.md`，勾选已完成任务并提交 PR
