# Implementation Plan: 升级 DSH 依赖到 `0.3.0-rc.2`

**Branch**: `chore/047-upgrade-dsh-deps` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/047-upgrade-dsh-deps/spec.md`

**Status**: Approved

## Open Decisions

*(无额外待确认实现决策；规格已批准 D-001 同步适配与 D-002 实机测试安排)*

## Clarifications

### Session 2026-12-14

- [P-001] Q: 非 `dsh-*` 的 `@deepseek-ai/*` 依赖是否主动升级？ -> A: 与 `@deepseek-ai/dsh@0.3.0-rc.2` 声明保持一致，现有 `cordis` `~4.2.0`、`cordis-plugin-loader` `~1.2.0` 已满足，保持不变；以 `pnpm peers check` 验证。
- [P-002] Q: 如何确定具体兼容适配点？ -> A: 执行 `pnpm install` 后运行全量检查与构建，按实际报错适配源码、配置、测试与文档。

## Review Record

- 2026-12-14 | Decision: Approved | Scope: current full document | Open items: none | Risks: `0.3.0-rc.2` 为 RC 版本，可能存在未预见的接口变更；合并等待用户验收

## Summary

将本仓库全部 `@deepseek-ai/dsh-*` 依赖从 `0.3.0-rc.1` 升级到 `0.3.0-rc.2`，同步更新 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 与 `pnpm-lock.yaml`，按实际报错完成兼容适配，执行 `pnpm format && pnpm check && pnpm build` 全量验证后在真实宿主完成实机测试并交付报告。

## Technical Context

**Language/Version**: TypeScript 6.0.3 (ES2024, ESM), Node.js `^24.22.3 || >=26.13.1`

**Primary Dependencies**: `@deepseek-ai/cordis` `~4.2.0`, `@deepseek-ai/cordis-plugin-loader` `~1.2.0`, 14 个 `@deepseek-ai/dsh-*` 依赖 `0.3.0-rc.2`, React 19 开发依赖保持不变, `yaml` `^2.9.1`

**Storage**: N/A

**Testing**: Vitest 4 (`pnpm test:code` 源码测试 + `pnpm test:dist` 产物测试)

**Target Platform**: DeepSeek Harness `0.3.0-rc.2`（Web 与 Desktop 宿主）

**Project Type**: DSH 插件组合包（多入口宿主 ESM + 单文件浏览器 CJS 闭包）

**Performance Goals**: 保持构建产物体积与外部依赖隔离不变

**Constraints**: 全部 `@deepseek-ai/dsh-*` 版本唯一且与 `minimumReleaseAgeExclude` 对应；共享宿主实例保持 external；跟踪文件仅包含公网 URL 与仓库内路径

**Scale/Scope**: 依赖清单（`package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`）、受影响源码/测试/配置与归属文档

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 状态 | 核对结论 |
| --- | --- | --- |
| I. 宿主依赖版本 | PASS | 全部 `@deepseek-ai/dsh-*` 锁定 `0.3.0-rc.2`；`cordis`、`cordis-plugin-loader`、`cordis-plugin-include`、`schemastery` 与目标版本声明一致；全部受约束的 `@deepseek-ai/*` 列入 `minimumReleaseAgeExclude` 并清理旧条目；以 `pnpm peers check` 验证 |
| II. 测试同步 | PASS | 同步更新受影响测试，`tests/dependency-versions.test.ts` 与产物测试回归；本地验证后执行实机测试并交付报告，明确版本号 `0.3.0-rc.1` → `0.3.0-rc.2` |
| III. 文档结构 | PASS | 仅更新受影响的 `docs/` 归属文档；`CHANGELOG.md` 在 push 或 merge 时维护 |
| IV. 质量门禁 | PASS | 变更完成后运行 `pnpm format && pnpm check && pnpm build` |
| V. 公开引用 | PASS | 全部跟踪文件仅引用公网 URL 或仓库内路径 |

## Project Structure

### Documentation (this feature)

```text
specs/047-upgrade-dsh-deps/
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
tests/
docs/
```

**Structure Decision**: 沿用现有单仓库插件包结构，原地更新依赖、兼容适配、测试与文档。

## Complexity Tracking

*(无宪章偏离)*
