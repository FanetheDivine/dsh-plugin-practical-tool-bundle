# Implementation Plan: 配置压缩参数（独立 Compaction 配置行）

**Branch**: `feat/042-compaction-config-row` | **Date**: 2026-12-07 | **Spec**: [spec.md](./spec.md)

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-07

- [User Clarification] 直接在 `cordis.patch.yml` 新增一行：自定义 ID `compaction-config`，模块 `@deepseek-ai/dsh-compaction-basic`，默认配置 `thresholdRatio: 0.4`、`retainRatio: 0.05`；不改动「官方功能开关」行；通过 `configEditor` + 前端行配置面板实现界面展示、修改与热重载生效，并在浏览器实测。

## Review Record

- 2026-12-07 | Decision: Approved (用户明确澄清最小方案并指示直接实现与实测) | Scope: current full plan | Open items: none | Risks: `configEditor.edit()` 依赖当前运行在可写 profile 且宿主已挂载 `configEditor`；无 `configEditor` 时自动降级为只读展示。

## Summary

1. 在 `cordis.patch.yml` 新增独立行 `id: compaction-config`，`name: '@deepseek-ai/dsh-compaction-basic'`，`config: { thresholdRatio: 0.4, retainRatio: 0.05 }`。
2. 在根行状态路由（`src/rows.ts`、`src/row-status.ts`）纳入 `compactionConfig` 行状态，并新增 `src/compaction-config.ts` 提供配置校验、读取与通过宿主 `configEditor.edit()` 持久化热重载服务及 `GET`/`POST /api/dsh-practical-tools/compaction-config` 路由（由根行 `src/index.ts` 注册）。
3. 新增前端配置面板 `src/client/compaction-config.tsx`（含「配置压缩参数」标题、`thresholdRatio`/`retainRatio` 数值编辑、实时校验、保存、恢复默认与只读/错误提示），在 `src/client/locales.ts` 补齐 `zh`/`en` 双语字典，并在 `src/client/status.ts` 按 `compactionConfig` 状态装卸该 `plugins.row.config` 槽位（key 为 `dsh-plugin-practical-tool-bundle#compaction-config`）。
4. 同步补齐单元测试、打包回归、文档更新，随后构建并在真实隔离 DSH profile + Chrome 浏览器完成端到端显示、修改、刷新与生效验证。

## Technical Context

- **Language/Version**: TypeScript 6.0 / Node.js >= 24.9 / React 18
- **Target Host**: `@deepseek-ai/dsh` `0.2.2-rc.5`（已自带 `@deepseek-ai/dsh-compaction-basic`、`@deepseek-ai/dsh-config-editor`）
- **Persistence**: 直接复用宿主 `ctx.get('configEditor').edit(entry, change)`，原位写入当前 profile 的 `cordis.patch.yml` 并自动触发 `reconcileProfilePatches` 热重载重建 `compaction-config` 行实例；不新增任何依赖或外部存储文件。
- **Testing**: Vitest（`tests/compaction-config.test.ts`、`tests/client-compaction-config.test.ts`、`tests/row-status.test.ts`、`tests/client-status.test.ts`、`tests/metadata.test.ts`、`tests/package-pack.test.ts`）+ 真实 DSH 实例 + Playwright Chrome 浏览器端到端实测。

## Constitution Check

- [x] **Principle I（宿主依赖版本）**：不新增任何 `@deepseek-ai/*` 依赖，全部对齐 `0.2.2-rc.5`。
- [x] **Principle II（测试同步）**：同步新增 `tests/compaction-config.test.ts`、`tests/client-compaction-config.test.ts`，更新 `tests/row-status.test.ts`、`tests/client-status.test.ts`；全部单元测试使用 `tests/helpers.ts` 模拟 `ctx`；保留 `package-pack` 打包回归并执行真实宿主与浏览器端到端测试。
- [x] **Principle III（文档结构）**：同步更新 `README.md`、`docs/how-it-works.md`、`docs/development.md`、`docs/i18n.md`、`locale/{zh,en}.json`、`package.json` 描述及 `CHANGELOG.md`；每文件顶部写职责注释，函数常量写一句话注释。
- [x] **Principle IV（质量门禁）**：变更后执行 `pnpm format && pnpm check && pnpm build` 并全部通过。
- [x] **Principle V（公开引用）**：全部跟踪文件仅含仓库内路径或公网 URL，无本机绝对路径或隐私信息。

## Project Structure

```text
cordis.patch.yml                      # 新增 compaction-config 行（@deepseek-ai/dsh-compaction-basic, 0.4/0.05）
src/
├── rows.ts                           # 新增 ROW_IDS.compactionConfig、COMPACTION_CONFIG_PATH、RowName 成员
├── row-status.ts                     # 汇总新增 compactionConfig 行状态
├── compaction-config.ts              # 校验、读写、configEditor 热重载及 GET/POST 路由注册
├── index.ts                          # 根行注册状态路由 + compaction-config 读写路由
└── client/
    ├── locales.ts                    # 新增 compactionConfig.* 中英文字典
    ├── compaction-config.tsx         # 「配置压缩参数」行配置面板与 plugins.row.config 槽位注册
    └── status.ts                     # 监听 compactionConfig 行状态并装卸面板块
tests/
├── compaction-config.test.ts         # 校验、快照读取、configEditor 写入与路由测试
├── client-compaction-config.test.ts  # 面板渲染、字典键集、校验、保存/重置交互测试
├── row-status.test.ts                # 补充 compactionConfig 行状态断言
└── client-status.test.ts             # 补充 compactionConfig 块装卸断言
```

## HTTP Route Contract

### `GET /api/dsh-practical-tools/compaction-config`

返回当前 `compaction-config` 行的运行状态与配置：

```json
{
  "ok": true,
  "available": true,
  "writable": true,
  "config": { "thresholdRatio": 0.4, "retainRatio": 0.05 },
  "defaults": { "thresholdRatio": 0.4, "retainRatio": 0.05 }
}
```

- `available`: loader 中能找到 `compaction-config` 且处于运行状态（未 disabled 且 fiber ACTIVE/LOADING）。
- `writable`: 宿主挂载了 `configEditor` 且其 `entries()` 中存在 `compaction-config`。
- `config`: 从运行中条目读取当前生效的 `thresholdRatio` 与 `retainRatio`（优先读 `entry.options.config`，缺省回落默认值 `0.4` / `0.05`）。

### `POST /api/dsh-practical-tools/compaction-config`

请求体：`{ "thresholdRatio": number, "retainRatio": number }`（或 `{ "reset": true }` 恢复默认 `0.4` / `0.05`）。

- 校验：两者为有限数字、处于 `(0, 1]`、且 `retainRatio < thresholdRatio`。非法返回 `400 { ok: false, error: 'invalid-request' }`。
- 环境不可写或条目不存在返回 `409 { ok: false, error: 'unavailable' }`。
- `configEditor.edit(entry, current => ({ ...current, thresholdRatio, retainRatio }))` 执行失败返回 `500 { ok: false, error: 'apply-failed', message }`。
- 写入并热重载成功后返回 `200` 及最新快照（含 `config`、`defaults`、`available`、`writable`）。

## Complexity Tracking

*无偏离宪章项。*
