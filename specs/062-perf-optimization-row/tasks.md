# Tasks: 性能优化行与前端性能治理

**Input**: Design documents from `specs/062-perf-optimization-row/`
**Prerequisites**: `plan.md` (Waived), `spec.md` (Waived), `research.md`, `quickstart.md`

## Phase 1: User Story 1 - 新增「性能优化」功能行与行顺序调整 (Priority: P1)

**Goal**: 调整 `cordis.patch.yml` 行顺序，新增默认启用的独立功能行 `perf-optimization`（「性能优化」），启用时禁用宿主包含右侧栏轨道的过渡动画，停用时移除样式，并配齐元数据、构建入口与单元测试。

**Independent Test**: 运行 `tests/client-perf-optimization.test.ts`、`tests/cordis-patch.test.ts`、`tests/row-status.test.ts`、`tests/package-pack.test.ts` 验证行声明顺序、状态路由字段与前端样式热装卸。

- [X] T001 [US1] 更新 `cordis.patch.yml`：将 `claude-skills` 与 `restart-button` 移到 `session-sweeper` 之上，在 `preset-lite` 后新增 `perf-optimization` 功能行声明
- [X] T002 [P] [US1] 新增 `rows/perf-optimization/icon.svg`、`rows/perf-optimization/locale/zh.json` 与 `rows/perf-optimization/locale/en.json` 行元数据
- [X] T003 [P] [US1] 新增宿主入口 `src/perf-optimization/index.ts` 与前端分包入口 `src/client/perf-optimization.ts`（注入/移除禁用右侧栏 `[data-animating]` 过渡动画的 `<style>`）
- [X] T004 [US1] 更新 `src/rows.ts`、`src/row-status.ts`、`src/client/status.ts`、`package.json`、`tsdown.config.ts`：接入 `perfOptimization` 行标识、状态路由字段、前端按需分包 `client.perf-optimization.js` 与构建导出，同时将 `WATCH_INTERVAL` 调整为 `10000` 毫秒
- [X] T005 [US1] 新增 `tests/client-perf-optimization.test.ts` 并更新 `tests/row-status.test.ts`、`tests/status-route.test.ts`、`tests/client-status.test.ts`、`tests/cordis-patch.test.ts`、`tests/package-pack.test.ts` 回归行顺序、10 秒轮询与 `perf-optimization` 热装卸

---

## Phase 2: User Story 2 - 纯 CSS 伪元素 `@` 引用、右侧栏观察收敛与无闪烁隐藏项同步 (Priority: P1)

**Goal**: 将 `hover-mention.ts` 改为纯 CSS 伪元素挂载于宿主 `.accessory::after`（0 额外 DOM、0 `MutationObserver`）；重构 `hidden-files.ts` 移除模拟三连点并优先调用宿主 `setSearchPreferences` 直接同步内存与本地存储；将 `hidden-files.ts` 与 `editable-document.tsx` 的观察器各自收敛至 `[data-rightbar-col]` 隔离聊天区更新。

**Independent Test**: 运行 `tests/client-sidebar-hover-mention.test.ts` 与 `tests/client-sidebar-file-tools.test.ts` 验证 0 按钮注入、点击 `.accessory` 插入路径且阻止冒泡、无闪烁同步隐藏项、降级策略与聊天区更新 0 触发。

- [X] T006 [P] [US2] 重构 `src/client/sidebar-file-tools/hover-mention.ts`：移除 `MutationObserver` 与每行 `<button>` 注入，使用纯 CSS `.accessory::after` 伪元素展示 `@`，点击行尾 `.accessory` 区域时阻止冒泡并校验/插入路径引用
- [X] T007 [P] [US2] 重构 `src/client/sidebar-file-tools/hidden-files.ts` 与 `src/client/sidebar-file-tools/index.tsx`：删除模拟三连点，优先通过 `ctx.slots.entries('sidebar.right.pane.tab')` 调用宿主 `setSearchPreferences` 同步已知及新增工作区并支持安全降级，将隐藏目录标记观察器收敛至 `[data-rightbar-col]`
- [X] T008 [P] [US2] 优化 `src/client/sidebar-file-tools/editable-document.tsx`：将 `installViewerMenuCoordinator` 的全页 `document.body` `subtree: true` 监听收敛至 `[data-rightbar-col]`，对 Portal 顶层菜单弹层仅保留 `document.body` 浅层（`subtree: false`）直子监听
- [X] T009 [US2] 更新 `tests/client-sidebar-hover-mention.test.ts` 与 `tests/client-sidebar-file-tools.test.ts`：覆盖纯 CSS 伪元素点击隔离与清理、宿主 `setSearchPreferences` 直接同步与降级、模拟三连点移除、以及聊天区 DOM 变更隔离验证

---

## Phase 3: User Story 3 - 项目 Claude 技能并发读取 (Priority: P2)

**Goal**: 将 `src/claude-skills/provider.ts` 的 `discoverRoot()` 改为有界并发读取多个技能文件，保持顺序确定性、错误隔离与取消响应。

**Independent Test**: 运行 `tests/claude-skills.test.ts` 验证多技能并发读取顺序一致、异常隔离与中止响应。

- [X] T010 [US3] 更新 `src/claude-skills/provider.ts`：将 `discoverRoot()` 的串行读取改为有界并发（上限 8），按目录顺序保留候选并维持单文件错误隔离与 `AbortSignal` 提前中止
- [X] T011 [US3] 更新 `tests/claude-skills.test.ts`：新增并发读取行为（重叠读取、结果顺序与单文件错误隔离）回归测试

---

## Phase 4: Polish & 质量门禁与文档同步

**Goal**: 同步全部用户文档、技术文档与 `CHANGELOG.md`，通过格式化、静态检查、代码测试与构建产物测试全套门禁，随后完成实机验证并保留现场。

**Independent Test**: 执行 `pnpm format && pnpm check` 与 `pnpm build` 全部通过，并在独立隔离的 DSH Web 实例上实机核验 6 项变更。

- [X] T012 [P] 同步更新 `README.md`、`AGENTS.md`、`docs/how-it-works.md`、`docs/development.md`、`docs/known-risks.md` 与 `CHANGELOG.md`
- [X] T013 运行 `pnpm format && pnpm check` 与 `pnpm build`，修复任何静态检查、类型检查、单测或打包测试问题
- [X] T014 按 `.dsh/skills/real-device-test` 启动独立隔离的 DSH Web 实例加载本 worktree 产物，端到端实机验证全部 6 项变更并保留该测试实例现场供用户查看

---

## Phase 5: Issue I-001 精简 `hidden-files`（删除 MutationObserver、半透明与兜底同步）

**Goal**: 响应 `I-001`，删除 `hidden-files.ts` 的全部 `MutationObserver`、隐藏目录透明度样式与 DOM 兜底同步，只保留通过宿主 `setSearchPreferences` 默认开启隐藏项显示、工作区/会话订阅同步与手动关闭记忆。

**Independent Test**: 运行 `tests/client-sidebar-file-tools.test.ts` 与 `pnpm full-check`，并在端口 `3262` 实机现场确认 `hidden-files` 无样式注入、无 `MutationObserver`、无兜底点击且隐藏项正常显示。

- [X] T015 [US2] 按 `I-001` 精简 `src/client/sidebar-file-tools/hidden-files.ts`：移除全部 `MutationObserver`、隐藏文件夹半透明样式与标记逻辑、以及降级点击兜底同步，仅保留宿主 `setSearchPreferences` 同步、工作区/会话订阅与用户手动关闭记忆
- [X] T016 [US2] 更新 `tests/client-sidebar-file-tools.test.ts`、`README.md`、`rows/sidebar-file-tools/locale/zh.json`、`rows/sidebar-file-tools/locale/en.json`、`cordis.patch.yml`、`docs/known-risks.md`、`CHANGELOG.md` 以匹配 `I-001`
- [X] T017 运行 `pnpm format && pnpm full-check` 并在独立隔离实机现场（端口 `3262`）复验 `I-001` 生效且无控制台报错，继续保留实机现场

## Dependencies & Execution Order

- Phase 1（US1）可独立完成并提交。
- Phase 2（US2）与 Phase 3（US3）均不阻塞彼此，按优先级依次实现并独立提交。
- Phase 4（Polish）依赖 Phase 1~3 全部完成。
