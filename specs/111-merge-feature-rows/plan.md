# Implementation Plan: 合并功能行并调整行顺序

**Branch**: `refactor/111-merge-feature-rows` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

将插件的 9 个功能行收敛为 5 个功能行，并按「简洁模式 → Agent 优化 → 体验优化 → 小工具 → 官方插件配置」排序：

1. 新增「体验优化」行 `experience-optimization`，以 `Config` volatile schema 聚合 5 个独立开关（`sidebarFileTools`、`keepTerminalMounted`、`disableTransitions`、`claudeSkills`、`reasoningReset`），后端按开关热装卸对应子插件，前端提供 DSH 原生配置面板并拆分动画样式与终端保持连接两个独立 fiber。
2. 新增「小工具」行 `widgets`，以 `Config` volatile schema 聚合 2 个独立开关（`restart`、`sweeper`），后端按开关热装卸重启与清理路由，前端提供 DSH 原生配置面板。
3. 扩展根行状态路由 `readRowStatus`，从 `loader.entries()` 的 `fiber.effectiveConfig` / `options.config` 读取合并行子开关状态，并在配置面板保存成功后经自定义事件立即刷新前端按需分包装卸。
4. 清理原有 6 个独立行的清单声明、包导出、宿主入口与 `rows/` 资源，同步更新文档与隔离实机测试脚本并留存配置页截图。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js >= 24.9.0（ESM 宿主入口 + CJS 浏览器分包）

**Primary Dependencies**: `@deepseek-ai/cordis`, `@deepseek-ai/schemastery`, `@deepseek-ai/dsh-client-ui-primitives`, `@deepseek-ai/dsh-client-ui-plugin-manager`, `react` 19, `yaml`

**Storage**: DSH 宿主 profile 配置（`cordis.patch.yml` 经宿主 `props.form.mutate` 读写持久化）

**Testing**: Vitest 4（`pnpm test:code` 纯 Node 单测 + `pnpm test:dist` 打包产物回归）+ Playwright 隔离实机测试（同版本 `@deepseek-ai/dsh`）

**Target Platform**: DSH Web 与 Desktop 宿主（Node 后端 + 现代浏览器前端）

**Performance Goals**: 首屏仍仅加载 `dist/client.js`，新增配置面板分包仅在对应行启用时按需加载；开关保存后状态刷新在一次同源 GET 内完成

**Constraints**: 遵循宿主依赖版本锁定、DSH 原生 UI 风格、纯函数单测边界与隔离实机四项约束

**Scale/Scope**: 根行 + 5 个功能行 + 2 个预设子行；约 15 个核心源码/配置/测试文件变更与 6 个旧行目录清理

## Constitution Check

*GATE: Checked before Phase 0 and re-checked after Phase 1 design.*

| 原则 | 检查项 | 状态 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | 不变更 `package.json` 与 `pnpm-workspace.yaml` 的任何 `@deepseek-ai/*` 依赖版本 | PASS | 本次重构不涉及依赖变更 |
| II. 测试原则 — 范围 | 同步维护 `row-status`、`status-route`、`client-status`、`experience-optimization`、`widgets`、`client-experience-optimization`、`client-widgets`、`client-perf-optimization` 与 `package-pack` 测试；不测静态文案、标点、CSS 字面值与历史已删功能名 | PASS | 全部单测聚焦函数行为与边界 |
| II. 测试原则 — 单元测试 | 纯 Node 环境下测试配置解析、差异写入、子插件热切换、状态推导与分包装卸；覆盖空值、非法输入、缺失 loader、重复释放与失败分支；无假 DOM、`renderToStaticMarkup` 或测 mock 自身 | PASS | 见下方函数边界清单 |
| II. 测试原则 — 确定性 | 显式 DI 注入环境与能力入口，无真实短延时与本机环境探测，每条用例后还原状态 | PASS | 沿用 `makeCtx` 与 `RowWatchEnv` DI |
| II. 测试原则 — 实机验证 | 涉及前端 UI、DOM、宿主装载与通信，执行四项隔离约束的真实 DSH 实机测试并截取配置页与新行配置页截图 | PASS | 见下方实机测试场景清单 |
| II. 测试原则 — 发布回归 | `package-pack` 与 `dist-freshness` 验证新 5 行产物、元数据与图标进包，排除源码与内部目录 | PASS | 随 `pnpm run full-check` 自动执行 |
| III. 文档结构 | 同步更新 `README.md`、`AGENTS.md`、`docs/how-it-works.md`、`docs/development.md` 与 `CHANGELOG.md`（合并前），遵守技术文档单一归属与注释规则 | PASS | 纳入收尾阶段任务 |
| IV. 质量门禁 | 局部 `pnpm format && pnpm check`，交付前 `pnpm format && pnpm run full-check` 退出码 0 | PASS | 纳入最终门禁任务 |
| V. 公开引用 | 提交到 git 的全部文件仅含公网 URL 与仓库内路径，实机截图与本地路径不入库 | PASS | 截图存放在隔离实机临时目录 |
| VI. 前端 UI 风格 | 两处新行配置面板复用 `@deepseek-ai/dsh-client-ui-primitives` 的 `Switch`、`Button` 与 `--dsw-*` 主题令牌及 `props.form` | PASS | 与 `AgentOptimizationConfigPanel` 风格一致 |
| VII. 脚本输出克制 | 更新 `.dsh/skills/real-device-test/scripts/{run-test.mjs,browser-test.mjs}` 保持单行 `PASS`/`FAIL` 输出，不引入周期性刷屏命令 | PASS | 沿用现有脚本输出格式 |

### 纯函数单测边界清单（原则 II）

| 模块 | 被测函数 / 入口 | 覆盖正常与边界分支 |
| --- | --- | --- |
| `src/experience-optimization/index.ts` | `resolveExperienceOptimizationConfig`, `apply` | 缺省/空对象/非对象/非法类型回落 `true`；`Volatile` `.get()` 解包与抛错兜底；单开关 `false` 仅卸载对应子插件不影响其余；`loader/volatile-update` 串行热切换（关闭再开启）；整行 dispose 释放全部已挂子插件 |
| `src/widgets/index.ts` | `resolveWidgetsConfig`, `apply` | 缺省/非对象/非法类型回落 `true`；`Volatile` 解包；仅关闭 `restart` 或 `sweeper` 时另一项保持运行；热切换恢复与整行 dispose |
| `src/row-status.ts` | `readRowStatus` | 5 行激活与默认开关全开；`include:<id>` 前缀匹配；`fiber.effectiveConfig`（含 `Volatile`）与 `options.config` 单独关闭某子开关；行 `disabled: true` 或 fiber 非 `ACTIVE` 时整行及全部子能力返回 `false`；`loader === undefined` 全部返回 `null` |
| `src/client/experience-optimization.tsx` | `experienceOptimizationDraftFromConfig`, `experienceOptimizationConfigOps` | 缺省/非法值补齐默认 `true`；仅输出变更字段 `set` 操作；无改动返回空数组 |
| `src/client/widgets.tsx` | `widgetsDraftFromConfig`, `widgetsConfigOps` | 缺省/非法值补齐默认 `true`；仅输出变更字段 `set` 操作；无改动返回空数组 |
| `src/client/status.ts` | `startRowWatch` | 新 `ChunkKey`（含 `experienceOptimization`、`widgets`、`disableTransitions`、`keepTerminalMounted`）按需装卸；`disableTransitions` 与 `keepTerminalMounted` 独立卸载互不影响；收到 `ROW_STATUS_REFRESH_EVENT` 立即触发重新检查；卸载清理监听 |
| `src/index.ts` | `apply` | `GET /api/dsh-practical-tools/status` 返回合并后的完整 11 项状态键与 `loader` 缺失 `null` 行为 |

### 隔离实机测试场景清单（原则 II）

1. **装载与行顺序（A1–A3）**：隔离 DSH 宿主加载本包后，loader 仅激活根行与 5 个功能行（`preset-lite`、`agent-optimization`、`experience-optimization`、`widgets`、`official-features`），且不含 6 个已合并旧行；Plugins 页展开插件按「简洁模式、Agent 优化、体验优化、小工具、官方插件配置」顺序显示且每行图标互不重复。
2. **「体验优化」配置页与热切换（E4）**：打开「体验优化」配置页并截图；验证 5 个原生开关存在且默认开启；关闭「禁止过渡动画」保存后验证 `#dsh-perf-optimization-style` 立即移除且 `wide` 动画恢复，同时 `sidebarFileTools` 等其余能力仍可用；关闭「侧栏能力增强」保存后验证侧栏增强路由返回 404；重新全部开启保存后恢复正常。
3. **「小工具」配置页与热切换（E6）**：打开「小工具」配置页并截图；验证 2 个原生开关存在且默认开启；关闭「重启按钮」保存后验证侧栏底部重启按钮立即消失、`/restart/info` 返回 404 且清理会话按钮仍在；关闭「清理会话」保存后清理按钮消失、`/sweep` 返回 404；重新全部开启保存后两按钮均恢复。
4. **既有核心功能与截图交付**：Plugins 插件详情页（展示 5 行列表与顺序）截图、「体验优化」配置页截图、「小工具」配置页截图、「Agent 优化」与「官方插件配置」回归校验，全程零 `console.error` 与 `pageerror`。

## Project Structure

### Documentation (this feature)

```text
specs/111-merge-feature-rows/
├── spec.md              # Feature specification
├── research.md          # Repository findings & technical decisions
├── plan.md              # This file
├── data-model.md        # Config schemas & status model
├── quickstart.md        # Verification & real-device steps
└── tasks.md             # Dependency-ordered tasks
```

### Source Code (repository root)

```text
cordis.patch.yml                            # 根行 + 5 个功能行，按目标顺序排列
package.json                                # 更新 exports：新增 experience-optimization 与 widgets，移除 6 个旧独立行导出
tsdown.config.ts                            # 更新 HOST_ENTRIES 与 CLIENT_CHUNKS
rows/
├── lite-preset/                            # 保留
├── agent-optimization/                     # 保留
├── experience-optimization/                # 新增：icon.svg + locale/{zh,en}.json
├── widgets/                                # 新增：icon.svg + locale/{zh,en}.json
└── official-features/                      # 保留
src/
├── rows.ts                                 # 更新 ROW_IDS、RowName、ROW_NAME_TO_ID
├── row-status.ts                           # 读取合并行状态与有效子开关配置
├── experience-optimization.ts              # 新增：宿主入口桶
├── experience-optimization/
│   └── index.ts                            # 新增：5 开关 schema、解析与子插件热装卸
├── widgets.ts                              # 新增：宿主入口桶
├── widgets/
│   └── index.ts                            # 新增：2 开关 schema、解析与子插件热装卸
├── sidebar-file-tools/index.ts             # 更新 name 常量不依赖已删 ROW_IDS 字段
├── claude-skills/index.ts                  # 作为体验优化子能力复用
├── reasoning-reset/index.ts                # 作为体验优化子能力复用
├── restart/index.ts                        # 作为小工具子能力复用
├── sweeper/index.ts                        # 作为小工具子能力复用
└── client/
    ├── status.ts                           # 更新 ChunkKey、CHUNKS 与即时刷新事件
    ├── perf-optimization.ts                # 拆出 installDisableTransitions 与 installKeepTerminalMounted
    ├── experience-optimization.tsx         # 新增：「体验优化」配置面板分包
    ├── widgets.tsx                         # 新增：「小工具」配置面板分包
    ├── agent-optimization.tsx              # 保存成功后派发状态刷新事件
    └── locales.ts                          # 新增体验优化与小工具配置页中英文字典
tests/
├── experience-optimization.test.ts         # 新增
├── widgets.test.ts                         # 新增
├── client-experience-optimization.test.ts  # 新增
├── client-widgets.test.ts                  # 新增
├── row-status.test.ts                      # 更新
├── status-route.test.ts                    # 更新
├── client-status.test.ts                   # 更新
└── client-perf-optimization.test.ts        # 核对并保持通过
```

**Structure Decision**: 延续 `agent-optimization` 合并行的单文件入口桶（`src/<row>.ts`）+ 实现目录（`src/<row>/index.ts`）+ 客户端配置面板分包（`src/client/<row>.tsx`）三层结构，保留现有能力子目录作为领域模块复用，清理冗余旧独立行包装与元数据目录。

## Complexity Tracking

无宪章偏离项。
