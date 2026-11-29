# Tasks: 简洁模式预设

**Input**: `/specs/035-lite-preset/`

**Tests**: 规格 FR-009 要求单元测试，包含测试任务。

## Phase 1: 撤销与 lite（commit 1）

- [x] T001 删除 `src/standard-codex/`、补丁里的 `standard-codex` 行、`tsdown` 入口、`package.json` 导出与 `tests/standard-codex*.test.ts`
- [x] T002 新增 `src/lite-send-message/index.ts`：手写 `send_message` 定义与身份上下文
- [x] T003 在 `cordis.patch.yml` 新增 `preset-lite` 声明，含 16 工具模块、空 persona 前缀与 `codex-behavior` 子行
- [x] T004 `tsdown.config.ts` 增加 `lite-send-message`；`package.json` 增加 `./lite-send-message` 导出

## Phase 2: 测试（commit 2）

- [x] T005 [P] `tests/lite-send-message.test.ts`：工具注册、参数与输出 schema、执行映射、非法参数、身份文本
- [x] T006 [P] `tests/lite-preset.test.ts`：预设 id、名称、order、子行清单、工具模块、空 persona 前缀、三段子行、已裁模块缺失
- [x] T007 更新 `tests/metadata.test.ts`、`tests/support/dist-freshness.ts`、`tests/dist-freshness.test.ts`、`tests/package-pack.test.ts`
- [x] T008 运行 `pnpm format && pnpm check`

## Phase 3: 文档与元数据（commit 3）

- [x] T009 README 写「简洁模式预设」
- [x] T010 `docs/how-it-works.md` 写 `preset-lite` 与两个子行，删除标准模式叠加段
- [x] T011 `docs/development.md` 构建表与文件地图
- [x] T012 `docs/known-risks.md` 删除标准模式叠加条目
- [x] T013 `locale/`、`package.json` 描述、`CHANGELOG.md`
- [x] T014 `AGENTS.md` 项目说明改为简洁模式

## Phase 4: 验证与发布（commit 4 与发布）

- [x] T015 `pnpm build`
- [x] T016 真机 lite：16 工具、三段各一次、无模型名
- [x] T017 真机 standard：与官方基线系统提示词逐字一致
- [x] T018 填报告，清理 profile
- [x] T019 推 PR、等 CI、合并
- [x] T020 在 `main` 运行 `pnpm release`，记录 2.0.2 与 tag

## Dependencies

- Phase 2 依赖 Phase 1。
- Phase 3 依赖 Phase 1 的最终模块名。
- Phase 4 依赖前三阶段。
- 发布依赖 PR 合并。