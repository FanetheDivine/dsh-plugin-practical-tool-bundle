# Tasks: 不区分预设用 bash 替换 pwsh 工具

**Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Branch**: `feat/038-pwsh-bash-swap`

## Phase 1 规格与计划

- [x] T001 规格、需求清单与计划写入 `specs/038-pwsh-bash-swap/`
- [x] T002 核实生效时机：`agent/created` 串行 await，早于首次工具解析与提示词装配

## Phase 2 新行

- [x] T003 `src/bash-instead-of-pwsh/compose.ts`：平台与引擎判定、告警文本
- [x] T004 `src/bash-instead-of-pwsh/probe.ts`：打包引擎探针由 `lite-preset` 迁入
- [x] T005 `src/bash-instead-of-pwsh/host-plugins.ts`：执行器与宿主 `tool-bash` 的运行时解析
- [x] T006 `src/bash-instead-of-pwsh/index.ts`：会话作用域挂载、隐藏 `pwsh`、精简描述、四个生命周期与失败回退
- [x] T007 `cordis.patch.yml`：新增行 `bash-instead-of-pwsh`，注释不写行数
- [x] T008 `tsdown.config.ts` 与 `package.json`：入口、导出、行元数据子路径
- [x] T009 `rows/bash-instead-of-pwsh/`：locale 与图标

## Phase 3 简洁模式简化

- [x] T010 `src/lite-preset/index.ts` 只原样注册声明清单
- [x] T011 删除 `src/lite-preset/compose.ts` 与 `src/lite-bash-executor.ts`，移除对应导出

## Phase 4 测试

- [x] T012 `tests/bash-instead-of-pwsh.test.ts`：判定、预设无关、四个时机、失败回退、精简描述
- [x] T013 `tests/bash-instead-of-pwsh-probe.test.ts`：探针用例迁移
- [x] T014 `tests/lite-preset.test.ts`：声明不变、原样注册、不再导出执行器
- [x] T015 `tests/metadata.test.ts`、`tests/package-pack.test.ts`、`tests/support/dist-freshness.ts`、`tests/dist-freshness.test.ts` 同步行清单与产物
- [ ] T016 `pnpm format && pnpm check && pnpm build` 通过

## Phase 5 文档

- [ ] T017 `README.md`：新增替换行说明，更新简洁模式的 shell 来源；不写行数
- [ ] T018 `docs/how-it-works.md`：替换行机制、简洁模式简化
- [ ] T019 `docs/known-risks.md`、`docs/development.md`：风险与测试文件地图
- [ ] T020 `locale/`、`rows/` 元数据与 CHANGELOG

## Phase 6 实机测试

- [ ] T021 Windows 真机：标准与简洁模式会话的工具面、POSIX 命令、沙箱、后台任务
- [ ] T022 Windows 真机：引擎不可用回退、停用行恢复 `pwsh`

## Phase 7 合并

- [ ] T023 推送分支、创建 PR、等待 CI、合并