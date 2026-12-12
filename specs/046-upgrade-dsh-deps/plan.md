# Implementation Plan: 升级 DSH 依赖到 `0.3.0-rc.1`

**Branch**: `chore/046-upgrade-dsh-deps` | **Date**: 2026-12-12 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/046-upgrade-dsh-deps/spec.md`

**Status**: Waived

## Open Decisions

*(全部实现决策已按用户授权及探索结论收敛，无未决阻塞项)*

## Clarifications

### Session 2026-12-12

- [P-001] Q: `@deepseek-ai/dsh-session` 拆分出 `@deepseek-ai/dsh-session-store` 后如何声明？ -> A: 在 `package.json` 的 `peerDependencies` 与 `devDependencies` 以及 `pnpm-workspace.yaml` 中新增 `@deepseek-ai/dsh-session-store@0.3.0-rc.1`，并更新 `src/reasoning-reset/host.ts` 的导出源。
- [P-002] Q: 客户端升级到 React 19 后如何处理类型与测试别名？ -> A: 同步升级 `react`/`react-dom` 至 `^19.3.1` 及对应 `@types/react*` 至 `~19.3.0`，更新 `tests/support/primitives.ts` 到 `src/client/` 子路径并确保 React 19 下 `typecheck` 与 `test:code` 通过。
- [P-003] Q: `slim-tool-schema` 如何兼容 `tool-registry-ptc` 新命名？ -> A: 将 `CUSTOM_EXECUTOR_PATTERN` 扩展为同时匹配 `tool-executor-*` 与 `tool-registry-*`（排除 `native`），并补充单元测试。

## Review Record

- 2026-12-12 | Decision: Waived | Scope: current full document | Open items: none | Risks: 用户授权自主推进升级与本地验证；目标版本 `0.3.0-rc.1` 引入 React 19 与多处包拆分，实机验证按用户要求串行延后至本地验证完成并收到通知后执行

## Summary

将本仓库全部 `@deepseek-ai/dsh-*` 依赖从 `0.2.2-rc.5` 升级到 `0.3.0-rc.1`，将 `@deepseek-ai/cordis` 与 `@deepseek-ai/cordis-plugin-loader` 分别对齐到 `~4.2.0` 与 `~1.2.0`，将前端开发依赖升级到 React 19（`^19.3.1`），同步更新 `pnpm-workspace.yaml`、`pnpm-lock.yaml`，并针对 `0.3.0-rc.1` 的包拆分、工具注册表改名与前端源码结构迁移完成适配与全量本地验证（`pnpm format && pnpm check && pnpm build`）。

## Technical Context

**Language/Version**: TypeScript 6.0.3 (ES2024, ESM), Node.js >= 24.9.0 (local v24.9.0; CI Node 24)

**Primary Dependencies**: `@deepseek-ai/cordis` `~4.2.0`, `@deepseek-ai/cordis-plugin-loader` `~1.2.0`, `@deepseek-ai/dsh-*` `0.3.0-rc.1`, `react`/`react-dom` `^19.3.1`, `yaml` `^2.9.1`

**Storage**: N/A（不涉及存储格式变更）

**Testing**: Vitest 4 (`pnpm test:code` 源码测试 + `pnpm test:dist` 产物测试)

**Target Platform**: DeepSeek Harness `0.3.0-rc.1`（Web 与 Desktop 宿主，Windows/POSIX）

**Project Type**: DSH 插件组合包（多入口宿主 ESM + 单文件浏览器 CJS 闭包）

**Performance Goals**: 保持构建产物体积与外部依赖隔离不变

**Constraints**: 全部 `@deepseek-ai/dsh-*` 版本必须单一确切且与 `minimumReleaseAgeExclude` 一一对应；共享宿主实例（`cordis`、`dsh-home-paths`、`dsh-llm`、`dsh-session`、`dsh-session-store`、`dsh-skill`）必须保持 external；跟踪文件仅包含公网 URL 与仓库内路径

**Scale/Scope**: 依赖清单（`package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`）、受影响源码（`reasoning-reset`、`slim-tool-schema`、`client` 等）、测试与归属文档

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 状态 | 核对结论 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 全部 `@deepseek-ai/dsh-*` 锁定 `0.3.0-rc.1`；`cordis` 用 `~4.2.0`、`cordis-plugin-loader` 用 `~1.2.0`；全部 `dsh-*` 列入 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 并清理旧条目 |
| II. 测试同步 | PASS | 同步更新 `tests/support/primitives.ts`、`tests/slim-tool-schema.test.ts` 与其他受影响测试；`tests/dependency-versions.test.ts` 与 `tests/package-pack.test.ts` 回归；本地验证后按用户指令等待通知执行实机测试，并在交付说明中标注版本号变化（`0.2.2-rc.5` → `0.3.0-rc.1`） |
| III. 文档结构 | PASS | 仅更新受影响机制与风险对应的 `docs/` 归属文档；`CHANGELOG.md` 在 push 或 merge 时维护 |
| IV. 质量门禁 | PASS | 变更完成后运行 `pnpm format && pnpm check && pnpm build` |
| V. 公开引用 | PASS | 全部跟踪文件仅引用公网 URL 或仓库内路径 |

## Project Structure

### Documentation (this feature)

```text
specs/046-upgrade-dsh-deps/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── checklists/
│   └── requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
package.json
pnpm-workspace.yaml
pnpm-lock.yaml
vitest.config.ts
tsdown.config.ts
src/
├── reasoning-reset/host.ts
├── slim-tool-schema/index.ts
├── client/
└── ...
tests/
├── dependency-versions.test.ts
├── slim-tool-schema.test.ts
├── support/primitives.ts
└── ...
docs/
├── development.md
├── known-risks.md
└── ...
```

**Structure Decision**: 沿用现有单仓库插件包结构，不新增目录或子包；按受影响模块原地更新依赖、兼容适配、测试与文档。

## Complexity Tracking

*(无宪章偏离)*
