# Tasks: 调整功能行顺序、合并官方插件配置与美化配置界面

**Input**: Design documents from `specs/055-reorganize-rows-ui/`
**Prerequisites**: plan.md, spec.md

## Phase 1: 行结构、元数据与宿主配置服务

- [x] T001 调整 `cordis.patch.yml` 行顺序、合并 `compaction-config` 到 `official-features` 默认配置并更新注释
- [x] T002 [P] 更新 `rows/sidebar-file-tools/locale/{zh,en}.json` 与 `rows/official-features/locale/{zh,en}.json` 元数据
- [x] T003 更新 `src/rows.ts`、`src/row-status.ts` 与 `src/index.ts`（新增 `WORKTREE_CONFIG_PATH`，移除独立 `compactionConfig` 行状态，路由归属 `official-features`）
- [x] T004 更新 `src/compaction-config.ts` 以读写 `official-features` 的 `config.compaction` 并提供宿主 `@deepseek-ai/dsh-compaction-basic` 解析挂载能力
- [x] T005 新增 `src/official-features/worktree-config.ts` 实现 `@deepseek-ai/dsh-experimental-worktree` 目录校验、默认 `worktrees` 同步、配置服务与路由
- [x] T006 更新 `src/official-features/index.ts` 注册压缩/Worktree/功能开关三条路由，挂载压缩子插件并自动同步 Worktree 默认目录

## Phase 2: 前端组件美化与界面精简

- [x] T007 更新 `src/client/locales.ts`：新增 `worktreeConfig.*`，更新「文件能力增强」「官方插件配置」双语文案，删除恢复默认与重复标题说明词条
- [x] T008 更新 `src/client/status.ts` 移除独立的 `compactionConfig` 前端挂载块
- [x] T009 [P] 重构 `src/client/compaction-config.tsx` 为使用 DSH 原生 `Input`、`Button` 的压缩配置区块并移除「恢复默认」
- [x] T010 [P] 新增 `src/client/worktree-config.tsx` 实现使用 DSH 原生 `Input`、`Button`、`Tag` 的 Worktree 目录配置区块
- [x] T011 重构 `src/client/official-features.tsx` 整合「上下文压缩配置 → Worktree 配置 → 关闭的插件配置」三区块，并使用 DSH 原生 `Switch`、`Tag`、`Button` 美化样式
- [x] T012 [P] 精简并美化 `src/client/sidebar-file-tools/config-panel.tsx` 与 `src/client/sidebar-file-tools/font-size.ts`：移除重复标题说明、字号加减号与「恢复默认」，改用 DSH 原生 `Input`、`Button`

## Phase 3: 测试同步、文档更新与质量门禁

- [ ] T013 更新 `tests/support/primitives.ts` 补齐 `Button`、`Input`、`Switch`、`Tag` 测试桩
- [ ] T014 [P] 新增 `tests/worktree-config.test.ts` 与 `tests/client-worktree-config.test.ts`
- [ ] T015 [P] 更新 `tests/metadata.test.ts`、`tests/row-status.test.ts`、`tests/status-route.test.ts`、`tests/client-status.test.ts`、`tests/compaction-config.test.ts`、`tests/client-compaction-config.test.ts`、`tests/official-features-route.test.ts`、`tests/client-official-features.test.ts`、`tests/client-sidebar-file-tools.test.ts`、`tests/sidebar-file-tools-host.test.ts`
- [ ] T016 [P] 同步更新 `README.md`、`docs/how-it-works.md`、`docs/development.md`、`docs/i18n.md`、`AGENTS.md`
- [ ] T017 运行 `pnpm format && pnpm check && pnpm build` 验证全部测试、静态检查与产物打包测试通过
