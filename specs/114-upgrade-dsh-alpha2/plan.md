# Implementation Plan: 升级至 DSH 0.4.0-alpha.2 与直接删除会话

**Branch**: `feat/114-upgrade-dsh-alpha2` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

将插件依赖、构建与锁文件升级至 `@deepseek-ai/dsh@0.4.0-alpha.2` 及配套 `cordis`/`schemastery` 版本；修复 `sidebar-file-tools` 因 `WorkspaceFileScope.workspaceRoot` 移除改为 `roots` 导致的根目录解析与保护失效问题；并将 `session-sweeper` 改为调用宿主 `WorkspaceRegistry.deleteSession` 直接删除会话（前置 `workspace/session-activity` 检查跳过运行中会话），同步更新前端提示文案、文档与全套测试，完成四重隔离实机验证后交付 PR 与发布。

## Technical Context

**Language/Version**: TypeScript 6 / Node.js >= 24.9.0（DSH `0.4.0-alpha.2` 宿主建议 `^24.22.3 || >=26.13.1`）

**Primary Dependencies**: `@deepseek-ai/cordis` `~4.2.2-alpha.4`、`@deepseek-ai/schemastery` `~3.20.2-alpha.4`、`@deepseek-ai/dsh-*` `0.4.0-alpha.2`

**Storage**: Profile 配置通过宿主 `configEditor` 读写；会话持久化由宿主 `WorkspaceRegistry.deleteSession` 管理

**Testing**: Vitest (`pnpm test:code`, `pnpm test:dist`)、Biome、TypeScript (`pnpm run full-check`)、Playwright 隔离实机端到端验证 (`real-device-test`)

**Target Platform**: Windows / macOS / Linux DSH Web & Desktop 插件运行时

**Project Type**: DSH 插件包（多宿主入口 + 按需分包浏览器客户端）

**Constraints**: 严格满足宪章原则 I（同版本锁定与 `minimumReleaseAgeExclude`）、原则 II（纯 Node 单测确定性与四重隔离实机验证）、原则 IV（`full-check` 门禁）、原则 V（仅公开链接与仓库路径）、原则 VII（脚本克制输出）

**Scale/Scope**: 涉及 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`src/sidebar-file-tools/`、`src/sweeper/`、`src/client/`、相关 `tests/`、`docs/` 与 `.dsh/skills/real-device-test/`

## Constitution Check

- **原则 I（宿主依赖版本）**: 通过。全部直接 `@deepseek-ai/dsh-*` 锁定 `0.4.0-alpha.2`，`peerDependencies` 声明 `>=0.4.0-alpha.2`，`cordis`/`schemastery` 对齐 `4.2.2-alpha.4`/`3.20.2-alpha.4`，同步更新 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 并清理 `0.4.0-alpha.1`/`alpha.3` 旧条目，运行 `pnpm peers check` 与 `tests/dependency-versions.test.ts` 验证。
- **原则 II（测试原则）**: 通过。所有新增或修改的后端与前端纯函数具备确定性单测；无假 DOM 或跳过断言；涉及前后端 HTTP 通信与 UI 交互时执行四重隔离 `real-device-test`。
- **原则 III（文档结构）**: 通过。同步更新 `docs/how-it-works.md`、`docs/known-risks.md`，并在发布归档阶段由 `scripts/release-archive.mjs` 维护 `changelogs/`。
- **原则 IV（质量门禁）**: 通过。交付前执行 `pnpm format && pnpm run full-check` 且退出码为 `0`。
- **原则 V（公开引用）**: 通过。跟踪文件仅含仓库内相对路径与 GitHub 公开链接。
- **原则 VI（前端 UI 风格）**: 通过。`sweeper` 沿用现有 DSH `--dsw-*` 主题令牌与面板结构。
- **原则 VII（脚本输出克制）**: 通过。更新的 `browser-test.mjs` 沿用既有单行检查汇总格式。

### 原则 II 五项条款逐条核对与函数边界清单

1. **函数级纯单测清单**:
   - `createSidebarFileIoService`（[src/sidebar-file-tools/file-io.ts](./src/sidebar-file-tools/file-io.ts)）：`scopeOf` 返回 `{ sessionId, roots: [{ host: { kind: 'local' }, rootDir }] }`、空 `roots`、仅含 `exec-host` 绑定、`scopeOf` 抛错。
   - `createSidebarFileOpsService`（[src/sidebar-file-tools/file-ops.ts](./src/sidebar-file-tools/file-ops.ts)）：`roots` 形态下 `resolve`、`rename` 根目录保护、`delete` 根目录保护、相对路径读写及纯 `exec-host` 边界。
   - `installFileOpsContextMenu`（[src/client/sidebar-file-tools/context-menu.tsx](./src/client/sidebar-file-tools/context-menu.tsx)）：带 `hostId` 的远程目标返回空菜单项。
   - `createSweepHandler`（[src/sweeper/index.ts](./src/sweeper/index.ts)）：直接调用 `deleteSession` 不调用 `archiveSession`、合并 `ids` 与 `archivedSessionIds`、`keepIds` 保护、`workspace/session-activity` 运行中会话跳过、批内已删除子代理去重、`WorkspaceUnknownSessionError` 静默忽略、`WorkspaceSessionDeleteOriginError` 归入 `skipped`、`SessionAlreadyOwnedError` 归入 `deferred`、其他异常归入 `failed`、非法 id 与缺失 `deleteSession` 返回 `503`。
   - `createSweepApi` / `describeResult`（[src/client/sweeper.tsx](./src/client/sweeper.tsx)）：概览计数、结果文案格式化（无 `archived`）、HTTP 失败回退。
2. **隔离实机验证场景**:
   - 隔离安装 `@deepseek-ai/dsh@0.4.0-alpha.2` 后运行 `run-test.mjs` 与 `browser-test.mjs`（含 A1–A4、B1–B8、C1–C8、E1–E7），并补充验证直接删除会话端到端流程及 `sidebar-file-tools` 根目录保护与文本保存。

## Project Structure

### Documentation (this feature)

```text
specs/114-upgrade-dsh-alpha2/
├── spec.md
├── research.md
├── plan.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── sweep-api.md
└── tasks.md
```

### Source Code (repository root)

```text
package.json
pnpm-workspace.yaml
pnpm-lock.yaml
src/
├── sidebar-file-tools/
│   ├── file-io.ts
│   └── file-ops.ts
├── sweeper/
│   └── index.ts
└── client/
    ├── locales.ts
    ├── sweeper.tsx
    └── sidebar-file-tools/
        └── context-menu.tsx
tests/
├── sweeper.test.ts
├── client-sweeper.test.ts
├── sidebar-file-tools-host.test.ts
├── sidebar-file-ops-host.test.ts
└── client-sidebar-file-ops.test.ts
docs/
├── how-it-works.md
└── known-risks.md
.dsh/skills/real-device-test/
├── references/cases.md
└── scripts/browser-test.mjs
```

**Structure Decision**: 沿用既有模块布局，不新增额外入口或分包。
