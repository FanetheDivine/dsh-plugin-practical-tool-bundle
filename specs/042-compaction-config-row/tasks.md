# Tasks: 配置压缩参数（独立 Compaction 配置行）

**Input**: Design documents from `/specs/042-compaction-config-row/`
**Prerequisites**: [spec.md](./spec.md), [plan.md](./plan.md)

## Phase 1: 声明与宿主读写路由

- [x] T001 更新 `cordis.patch.yml`：在 `insert` 列表新增独立行 `id: compaction-config`、`name: '@deepseek-ai/dsh-compaction-basic'`、`config: { thresholdRatio: 0.4, retainRatio: 0.05 }`；保持 `official-features` 不变
- [x] T002 更新 `src/rows.ts` 与 `src/row-status.ts`：新增 `ROW_IDS.compactionConfig = 'compaction-config'`、`COMPACTION_CONFIG_PATH`、`RowName` 增加 `'compactionConfig'`
- [x] T003 新增 `src/compaction-config.ts`：导出默认常量（`DEFAULT_THRESHOLD_RATIO = 0.4`、`DEFAULT_RETAIN_RATIO = 0.05`）、参数校验函数、基于 `loader` 与 `configEditor` 的读写服务及 `registerCompactionConfigRoutes`
- [x] T004 更新 `src/index.ts`：在根行 `apply` 中注册 `compaction-config` 读写路由

## Phase 2: 前端「配置压缩参数」面板与中英文字典

- [x] T005 更新 `src/client/locales.ts`：新增 `compactionConfig.*` 中英文字典，中文主标题为「配置压缩参数」，英文为 `Compaction settings`
- [x] T006 新增 `src/client/compaction-config.tsx`：实现「配置压缩参数」面板组件（展示默认值 `0.4` / `0.05`、当前值编辑、即时校验、保存、恢复默认、只读与错误提示）及 `installCompactionConfig(ctx)`（注册 `plugins.row.config` 槽位，key 为 `dsh-plugin-practical-tool-bundle#compaction-config`）
- [x] T007 更新 `src/client/status.ts`：将 `compactionConfig` 加入界面块清单，按状态路由动态装卸

## Phase 3: 单元测试、文档与质量门禁

- [x] T008 [P] 新增 `tests/compaction-config.test.ts`：覆盖校验边界、快照读取、通过 `configEditor.edit()` 写入与恢复默认、只读/失败错误码、路由注册与卸载
- [x] T009 [P] 新增 `tests/client-compaction-config.test.ts`：覆盖槽位注册、中英文字典键集、默认值与状态渲染、输入校验、保存与恢复默认接口调用
- [x] T010 [P] 更新 `tests/row-status.test.ts` 与 `tests/client-status.test.ts`：覆盖新增的 `compactionConfig` 状态与界面块装卸
- [x] T011 [P] 更新 `README.md`、`docs/how-it-works.md`、`docs/development.md`、`docs/i18n.md`、`locale/{zh,en}.json`、`package.json` 描述及 `CHANGELOG.md`
- [x] T012 运行 `pnpm format && pnpm check && pnpm build`，确认类型检查、Lint、代码测试与构建打包回归全部通过

## Phase 4: 真实宿主与浏览器端到端实测

- [x] T013 搭建隔离实机测试 profile 并启动 DSH GUI，在 Chrome 浏览器实测：打开 Plugins 页进入本包 → 看到 `compaction-config` 独立行且原「官方功能开关」不变 → 点开进入「配置压缩参数」配置页 → 验证默认值 `0.4` / `0.05` 显示 → 修改为新值（如 `0.55` / `0.1`）并保存 → 刷新页面仍显示新值 → 核对 profile `cordis.patch.yml` 与运行中 `compaction-config` 实例配置已生效 → 测试恢复默认回到 `0.4` / `0.05` → 验证浏览器控制台零报错；清理临时测试 profile 与后台进程
