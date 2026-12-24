# Tasks: 区分「简洁模式」与「性能优化」功能行图标

**Input**: `specs/104-distinct-row-icons/` 下的 `spec.md`、`plan.md`、`research.md`、`data-model.md` 与 `quickstart.md`
**Tests**: 无新增单元测试；涉及前端 UI 资产，收尾阶段执行隔离实机验证与 `pnpm format && pnpm run full-check`。

## Phase 1: User Story 1 - 「性能优化」使用原「简洁模式」图标 (Priority: P1)

**Goal**: `rows/perf-optimization/icon.svg` 使用原简洁模式蓝紫渐变闪电图形，并保留 `Performance optimization` 标题。

- [X] T001 [P] [US1] 更新 `rows/perf-optimization/icon.svg`：沿用原 `rows/lite-preset/icon.svg` 的蓝紫渐变圆角方块与白色闪电图形，`<title>` 保持 `Performance optimization`，符合 `data-model.md` 中「性能优化图标」的尺寸与图形约束

## Phase 2: User Story 2 - 「简洁模式」获得可区分的新图标 (Priority: P1)

**Goal**: `rows/lite-preset/icon.svg` 使用新的蓝紫渐变圆角方块内白色羽毛图形，与性能优化图标明显区分。

- [X] T002 [P] [US2] 重绘 `rows/lite-preset/icon.svg`：36×36、`role="img"`、蓝紫渐变圆角方块内白色羽毛，`<title>` 保持 `Concise mode preset`，符合 `data-model.md` 中「简洁模式图标」的尺寸与图形约束

## Phase 3: Polish & Verification

**Goal**: 同步实机用例、文档与质量门禁，完成隔离实机图标验证。

- [X] T003 [P] 更新 `.dsh/skills/real-device-test/scripts/browser-test.mjs`：在插件明细页新增用例，读取「简洁模式」与「性能优化」行图标渲染地址，断言两者均加载成功且地址不同，并保存截图
- [X] T004 [P] 更新 `.dsh/skills/real-device-test/references/cases.md` 与 `.dsh/skills/real-device-test/SKILL.md`，记录新增的行图标区分用例
- [X] T005 [P] 更新 `CHANGELOG.md`，记录「简洁模式」与「性能优化」两行图标调整
- [X] T006 运行 `pnpm format && pnpm run full-check`，确保退出码为 `0`
- [X] T007 按 `quickstart.md` 执行隔离实机验证，确认插件管理页两行显示不同图标且控制台报错数为 `0`

## Dependencies & Execution Order

- T001 与 T002 修改不同文件，可并行执行。
- T003、T004、T005 依赖 T001 与 T002 完成后的图标形态。
- T006、T007 在实现与文档任务完成后执行。

## Phase 4: Issue I-001 - 重画「简洁模式」图标

**Goal**: 为 `rows/lite-preset/icon.svg` 绘制细节完整的羽毛图标，替换过于简陋的版本。

- [X] T008 [US2] 重绘 `rows/lite-preset/icon.svg`：蓝紫渐变圆角方块内放置白色谷歌 Gemini 四角星（Simple Icons googlegemini 适配），圆角方块尺寸与留白对齐性能优化图标，保持 36×36、`role="img"` 与 `Concise mode preset` 标题，符合 `data-model.md` 中「简洁模式图标」约束
- [X] T009 运行 `pnpm format && pnpm run full-check` 并执行隔离实机 E5 用例，确认两行图标加载成功且地址不同

## Phase 5: Issue I-002 & I-003 - 使用谷歌 Gemini 图标并对齐视觉尺寸

**Goal**: `rows/lite-preset/icon.svg` 使用谷歌 Gemini 四角星，圆角方块尺寸与留白和 `rows/perf-optimization/icon.svg` 一致。

- [X] T010 [US2] 重绘 `rows/lite-preset/icon.svg`：采用与性能优化行相同的 23×23 `rx="6"` 蓝紫渐变圆角方块，放置缩放居中的白色谷歌 Gemini 四角星，`<title>` 保持 `Concise mode preset`
- [X] T011 运行 `pnpm format && pnpm run full-check` 并执行隔离实机 E5 用例，确认两行图标加载成功、地址不同且视觉大小一致

## Phase 6: Issue I-004 - 背景使用谷歌 Gemini 渐变配色

**Goal**: `rows/lite-preset/icon.svg` 背景改用谷歌 Gemini 蓝紫粉渐变，与「性能优化」背景色区分。

- [X] T012 [US2] 将 `rows/lite-preset/icon.svg` 圆角方块背景改为 `#4285F4 → #9B72CB → #D96570` 渐变，保持 23×23 尺寸与白色 Gemini 四角星居中留白
- [X] T013 运行 `pnpm format && pnpm run full-check` 并执行隔离实机 E5 用例，确认两行图标加载成功、地址不同并留存截图

## Phase 7: Issue I-005 - 补充小星星

**Goal**: 在「简洁模式」图标主星周围补充 4 颗大小与透明度各异的小四角星。

- [X] T014 [US2] 在 `rows/lite-preset/icon.svg` 主星周围按四角分布添加 4 颗小四角星，保持白色主星清晰与 23×23 圆角方块尺寸
- [X] T015 运行 `pnpm format && pnpm run full-check` 并执行隔离实机 E5 用例，确认两行图标加载成功、地址不同并留存截图

## Phase 8: Issue I-006 - 去除小星星

**Goal**: 移除「简洁模式」图标中的 4 颗小星星，保留 Gemini 渐变背景与居中主星。

- [ ] T016 [US2] 更新 `rows/lite-preset/icon.svg`，删除 4 颗小星星并保留白色主四角星与 Gemini 渐变背景
- [ ] T017 运行 `pnpm format && pnpm run full-check` 并执行隔离实机 E5 用例，确认两行图标加载成功、地址不同并留存截图
