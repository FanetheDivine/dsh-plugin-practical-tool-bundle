# Implementation Plan: 升级 DSH 宿主至 0.4.0-alpha.1 并完成全链路适配

**Branch**: `feat/100-upgrade-dsh-v04` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

将 `dsh-plugin-practical-tool-bundle` 的宿主依赖对齐至 `@deepseek-ai/dsh` `0.4.0-alpha.1`，同步更新 `tsdown.config.ts` 的 `PLATFORM_MODULES` 与 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`，修复已确认的 5 处后端 API/配置破坏性变更与 1 处移动端样式重构破坏，随后通过 `pnpm format && pnpm run full-check` 及隔离 `0.4.0-alpha.1` 实机全链路验证并同步技术文档。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js `>=24.22.3`（兼容 `@deepseek-ai/dsh@0.4.0-alpha.1` 要求）  
**Primary Dependencies**: `@deepseek-ai/dsh-*@0.4.0-alpha.1`、`@deepseek-ai/cordis@~4.2.2-alpha.3`、`@deepseek-ai/schemastery@~3.20.2-alpha.3`、`react@^19.3.1`、`tsdown@^0.22.14`  
**Storage**: 本地文件（`cordis.patch.yml`、隔离会话 JSONL、`localStorage`）  
**Testing**: Vitest（`pnpm test:code` / `pnpm test:dist`）与隔离 Playwright 实机验证（`.dsh/skills/real-device-test`）  
**Target Platform**: Node.js 后端插件 + DSH Web/Desktop 浏览器前端  
**Project Type**: DSH 多行聚合插件包（`tsdown` 双目标打包）  
**Constraints**: 遵循 `.specify/constitution.md` 全部七项原则（特别是依赖同版本锁定、纯函数单测边界、四重隔离实机验证、公开引用与脚本输出克制）  
**Scale/Scope**: 涉及 `package.json`、`pnpm-workspace.yaml`、`tsdown.config.ts`、5 个后端源码模块、1 个前端样式表、对应单元测试、`docs/` 文档与实机测试脚本/报告

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查结论 | 说明 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 全部 `@deepseek-ai/dsh-*` 锁定 `0.4.0-alpha.1`，`peerDependencies` 设 `>=0.4.0-alpha.1`，同步 `cordis`/`schemastery` 并列入 `minimumReleaseAgeExclude`，安装后运行 `pnpm peers check` 与 `dependency-versions.test.ts` |
| II. 测试原则 | PASS | 纯函数单测仅测核心函数输入输出与边界（无假 DOM / 静态 HTML / mock 自测）；涉及前端 UI、宿主装载与 DSH 升级，强制执行隔离实机测试 |
| III. 文档结构 | PASS | 仅更新对应归属文档（`docs/known-risks.md`、`docs/how-it-works.md` 等）与 `CHANGELOG`，不相互复述 |
| IV. 质量门禁 | PASS | 交付前通过 `pnpm format && pnpm run full-check`（退出码 0） |
| V. 公开引用 | PASS | 所有 `specs/`、代码与文档仅使用仓库相对路径与 GitHub/npm 公网 URL |
| VI. 前端 UI 风格 | PASS | `assets/mobile.css` 复用 `0.4.0-alpha.1` `AppFrame` 与 `--dsw-*` 原生布局，不自造组件 |
| VII. 脚本输出克制 | PASS | 实机测试复用现有受约束脚本（日志落盘 + 阶段输出），若微调测试脚本保持输出克制 |

## Function Boundary List (Unit Tests)

- `src/job-background-wait/shadow.ts`: `resolveJobOutput(tools, agent)`（覆盖 `getRegistration` 优先、旧 `registered` 回退、PTC 下 `get()` 返回 `undefined` 边界）
- `src/job-background-wait/index.ts`: `declaresSdkTool(text, toolName)`（覆盖 `tools:sdk` 新格式 `Available run_code tool ...` / `tools.<name>:` 与旧缩进格式及未声明边界）
- `src/change-workdir/shell-workdir.ts`: `resolveShellTool(tools, toolName, agent)`（覆盖 `getRegistration` 优先、`registered` 回退与 PTC 边界）
- `src/reasoning-reset/index.ts`: `agent/request-finish` 处理器与载荷分类/剥离纯函数（覆盖 `reason.kind === 'error'`、`reason.kind === 'aborted'`、成功完成分支、`config.provider` 提取与不误重试边界）
- `src/compaction-config.ts`: 配置读写转换函数（覆盖写入 `retainRatio` 时携带 `retainTail: true`、剔除 `compactionRetries` 与非法输入边界）
- `src/lite-send-message/index.ts`: 上下文 `Agent` 解析、`resolveName` 必传 `AbortSignal` 与日志安全标识（覆盖 `Agent` 对象、缺省 `agent`、无 `exec.signal` 兜底、异常捕获边界）

## Isolated Real-Device Scenarios

遵循 `.dsh/skills/real-device-test/SKILL.md` 四重隔离约束执行：
1. 宿主安装与装载（`setup-env.sh` + `run-test.mjs`）：确认隔离安装 `@deepseek-ai/dsh@0.4.0-alpha.1`，全部行激活、哈希一致、无已删行残留。
2. 状态路由、探针、后端路由与真实工具流（`browser-test.mjs` A3/A4/B1-B8/E1-E3）：状态与探针正常、权限切换挂载 Git Bash、压缩配置持久化写入 `retainTail: true`、无控制台报错。
3. 前端桌面端与窄屏端交互（`browser-test.mjs` C1-C8）：侧栏按钮悬停、390px 窄屏下抽屉 `328px` 与按钮 `>= 44px`、`HeaderLeadingControls` 打开器、文件悬停 `@` 与原生右键引用。
4. 补充验证 PTC 会话与 `reasoning-reset` / `lite-send-message` 装载及运行（若 `browser-test.mjs` 未覆盖则通过同隔离环境补充接口/对话检查确认）。

## Project Structure

### Documentation (this feature)

```text
specs/100-upgrade-dsh-v04/
├── spec.md              # 需求规格说明
├── research.md          # 调研发现与技术决策
├── plan.md              # 本实施计划
├── quickstart.md        # 升级与实机验证运行指南
└── tasks.md             # 任务拆分（/speckit-tasks）
```

### Source Code (affected files)

```text
package.json                             # 锁定 dsh-* 0.4.0-alpha.1、peer 下界与 cordis/schemastery
pnpm-workspace.yaml                      # minimumReleaseAgeExclude 对齐新版本条目
pnpm-lock.yaml                           # pnpm install 解析刷新
tsdown.config.ts                         # PLATFORM_MODULES 对齐 v0.4.0-alpha.1
src/job-background-wait/shadow.ts        # 优先调用 tools.getRegistration()
src/job-background-wait/index.ts         # declaresSdkTool 适配新版 tools:sdk 格式
src/change-workdir/shell-workdir.ts      # 优先调用 tools.getRegistration()
src/reasoning-reset/index.ts             # 迁移 agent/request-error -> agent/request-finish
src/compaction-config.ts                 # 写入 retainRatio 时保留 retainTail: true
src/official-features/index.ts           # 若涉及 compactionRetries 字段清理同步核对
src/lite-send-message/index.ts           # Agent 对象与必传 AbortSignal 适配
assets/mobile.css                        # 基于 AppFrame 稳定属性重写移动端样式
tests/*.test.ts                          # 同步更新并补充对应纯函数边界单测
docs/known-risks.md                      # 更新宿主版本、mobile、compression 等说明
docs/how-it-works.md                     # 若涉及依赖/事件说明同步更新
```

**Structure Decision**: 保持现有双构建目录结构与单插件多导出格局，仅在已有对应模块文件与测试文件中做最小精准适配，不引入额外兼容层或冗余文件。

## Complexity Tracking

无宪章偏离项。
