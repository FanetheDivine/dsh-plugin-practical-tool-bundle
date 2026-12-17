# Implementation Plan: 调整功能行顺序、合并官方插件配置与美化配置界面

**Branch**: `feat/055-reorganize-rows-ui` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-16

- 用户要求自行推进，免除中途审批并保持全部 7 项需求完整落地。
- 经核查 `@deepseek-ai/dsh@0.3.0-rc.3` 与 `@deepseek-ai/dsh-web-app@0.3.0-rc.3`，`workspace-dependencies` 依然存在于官方宿主补丁清单，因此保留该开关。

## Review Record

- 2026-12-16 | Decision: Waived | Scope: current full plan | Open items: none | Risks: 若用户环境未启用官方 worktree 插件，Worktree 目录仅持久化在本行配置中，启用后自动同步。

## Summary

1. 重排 `cordis.patch.yml` 功能行顺序为主包、`sidebar-file-tools`（文件能力增强）、`official-features`（官方插件配置）、`preset-lite`（简洁模式），其余行顺序不变；移除独立的 `compaction-config` 行。
2. 在 `official-features` 宿主行整合三项职责：
   - 挂载宿主 `@deepseek-ai/dsh-compaction-basic` 并提供 `GET`/`POST /api/dsh-practical-tools/compaction-config` 读写本行 `config.compaction`（默认 `0.4` / `0.05`）。
   - 新增 `src/official-features/worktree-config.ts` 与 `GET`/`POST /api/dsh-practical-tools/worktree-config`，管理 `@deepseek-ai/dsh-experimental-worktree` 的 `directory`（默认 `worktrees`），启动时自动将未显式配置的宿主 `worktree` 行初始化为 `worktrees`，保存时经 `configEditor` 持久化热重载。
   - 保留受管六项官方宿主行开关路由 `GET`/`POST /api/dsh-practical-tools/official-features`（含经核实仍存在的 `workspace-dependencies`）。
3. 重构前端面板 UI，使用 `@deepseek-ai/dsh-client-ui-primitives` 的 `Input`、`Button`、`Switch`、`Tag` 与宿主 `--dsw-*` 设计令牌：
   - 「官方插件配置」面板按固定顺序渲染：上下文压缩配置、Worktree 配置、关闭的插件配置。
   - 「文件能力增强」面板删除顶部重复标题与说明、删除字号输入框两侧 `-`/`+` 按钮。
   - 删除全部面板中的「恢复默认」按钮。
4. 同步更新双语元数据、文档与全量测试，并完成 `pnpm format && pnpm check && pnpm build`。

## Technical Context

- **Language/Version**: TypeScript 6.0 / Node.js >= 24.9 / React 19
- **Target Host**: `@deepseek-ai/dsh` `0.3.0-rc.2` / `0.3.0-rc.3`
- **UI Primitives**: `@deepseek-ai/dsh-client-ui-primitives`（`PLATFORM_MODULES` 保持 external：`Input`、`Button`、`Switch`、`Tag`、`IconRefreshOutlineRegular`）
- **Persistence**: 复用宿主 `configEditor.edit()` 与 `pluginManager.setPluginEnabled()`，原位写入当前 profile 的 `cordis.patch.yml` 并热重载。
- **Testing**: Vitest (`code` + `dist` 项目)，使用 `tests/support/primitives.ts` 桩与 `tests/helpers.ts` 模拟 `ctx`。

## Constitution Check

- [x] **Principle I（宿主依赖版本）**：不新增或变动任何 `@deepseek-ai/*` 依赖版本，保持 `0.3.0-rc.2` 锁定一致。
- [x] **Principle II（测试同步）**：同步新增 `tests/worktree-config.test.ts` 与 `tests/client-worktree-config.test.ts`，更新 `tests/metadata.test.ts`、`tests/row-status.test.ts`、`tests/status-route.test.ts`、`tests/client-status.test.ts`、`tests/compaction-config.test.ts`、`tests/client-compaction-config.test.ts`、`tests/official-features-route.test.ts`、`tests/client-official-features.test.ts`、`tests/client-sidebar-file-tools.test.ts`、`tests/support/primitives.ts`，保留 `package-pack` 与 `client-bundle` 回归。
- [x] **Principle III（文档结构）**：同步更新 `README.md`、`rows/sidebar-file-tools/locale/{zh,en}.json`、`rows/official-features/locale/{zh,en}.json`、`docs/how-it-works.md`、`docs/development.md`、`docs/i18n.md` 与 `AGENTS.md`；保持单一归属与简洁注释。
- [x] **Principle IV（质量门禁）**：所有变更后执行 `pnpm format && pnpm check && pnpm build`。
- [x] **Principle V（公开引用）**：全部跟踪文件仅含仓库内路径或公网 URL。

## Project Structure

```text
cordis.patch.yml                              # 调整行顺序，合并 compaction-config 到 official-features
rows/
├── official-features/locale/{zh,en}.json     # 标题改为「官方插件配置」/ Official plugin settings
└── sidebar-file-tools/locale/{zh,en}.json    # 标题改为「文件能力增强」/ File tools
src/
├── rows.ts                                   # 新增 WORKTREE_CONFIG_PATH，移除 compactionConfig 行标识
├── row-status.ts                             # 移除独立 compactionConfig 行状态
├── index.ts                                  # 根行仅保留状态路由
├── compaction-config.ts                      # 读写 official-features 的 config.compaction，导出宿主压缩模块解析
├── official-features/
│   ├── index.ts                              # 注册三条路由、挂载宿主压缩子插件并同步 worktree 默认目录
│   └── worktree-config.ts                    # 新增 Worktree directory 校验、默认同步、服务与路由
└── client/
    ├── locales.ts                            # 更新文案、新增 worktreeConfig.*、移除恢复默认与重复文案
    ├── status.ts                             # 移除独立的 compactionConfig 界面块
    ├── compaction-config.tsx                 # 美化为使用 DSH 原生组件的上下文压缩配置区块（无恢复默认）
    ├── worktree-config.tsx                   # 新增使用 DSH 原生组件的 Worktree 配置区块（无恢复默认）
    ├── official-features.tsx                 # 整合三区块（压缩→Worktree→开关），使用 DSH Switch/Tag/Button
    └── sidebar-file-tools/
        ├── config-panel.tsx                  # 移除重复标题说明、加减号与恢复默认，使用 DSH Input/Button
        └── font-size.ts                      # 精简客户端接口
tests/
├── support/primitives.ts                     # 补齐 Button、Input、Switch、Tag 测试桩
├── worktree-config.test.ts                   # 新增 Worktree 配置宿主服务与路由测试
├── client-worktree-config.test.ts            # 新增 Worktree 配置区块前端测试
└── ...                                       # 同步更新受影响的既有单测与打包测试
```

## HTTP Route Contracts

### `GET` / `POST /api/dsh-practical-tools/compaction-config`

- 归属 `official-features` 行注册。
- 读取与写入 `official-features` 行的 `config.compaction`（默认 `{ thresholdRatio: 0.4, retainRatio: 0.05 }`）。
- `POST` 接受 `{ thresholdRatio: number, retainRatio: number }`，校验通过后通过 `configEditor.edit()` 持久化并热重载。

### `GET` / `POST /api/dsh-practical-tools/worktree-config`

- 归属 `official-features` 行注册。
- `GET` 返回：
  ```json
  {
    "ok": true,
    "available": true,
    "hostRowActive": true,
    "writable": true,
    "config": { "directory": "worktrees" },
    "defaults": { "directory": "worktrees" }
  }
  ```
- `POST` 接受 `{ directory: string }`：
  - 校验：`directory.trim()` 非空、不含 `\` 与 `:`、按 `/` 分段均非空且不为 `.` 或 `..`。非法返回 `400 { ok: false, error: 'invalid-request' }`。
  - 持久化：若宿主 `configEditor` 存在 `worktree` 行则更新其 `config.directory`，并同步更新 `official-features` 行的 `config.worktree.directory`。

## Complexity Tracking

*无偏离宪章项。*
