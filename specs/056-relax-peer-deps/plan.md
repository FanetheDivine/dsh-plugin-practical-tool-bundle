# Implementation Plan: 放宽宿主 peerDependencies 范围并记录版本漂移风险

**Branch**: `fix/056-relax-peer-deps` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/056-relax-peer-deps/spec.md`

**Status**: Waived

## Open Decisions

全部实现决策已确认，无未决项。

## Clarifications

### Session 2026-12-16

- 规格决策 D-001 至 D-004 已批准：peerDependencies 使用 `>=0.3.0-rc.2`，devDependencies 保持 `0.3.0-rc.2` 精确锁定，依赖版本测试校验下界等于锁定版本，同步修订宪章原则 I。
- [P-001] Q: 是否额外在 `package.json` 声明 `engines.dsh` 范围？ -> A: 不添加 `engines.dsh`。
- [P-002] Q: 同步修订宪章原则 I 时版本号如何递增？ -> A: MINOR，`2.3.0` → `2.4.0`。

## Review Record

- 2026-12-16 | Decision: Waived | Scope: current full plan | Open items: none | Risks: 用户明确要求自行推进，免除后续人工审批；`>=` 范围会放行后续 DSH 版本，API 不兼容需实机验证。

## Summary

1. 放宽 `package.json` 的 `peerDependencies` 中 5 个 `@deepseek-ai/dsh-*` 包为 `>=0.3.0-rc.2`，保持 `devDependencies` 精确锁定 `0.3.0-rc.2`，不添加 `engines.dsh`。
2. 重构 `tests/dependency-versions.test.ts`，分别校验开发依赖精确版本一致、peerDependencies 下界等于锁定版本、`minimumReleaseAgeExclude` 与锁文件一致性。
3. 在 `docs/known-risks.md` 记录放宽范围后的兼容边界、新版 DSH API 不匹配表现与升级后实机验证要求，并同步 `docs/development.md` 的测试说明。
4. 按用户要求把 `.specify/memory/constitution.md` 修订到 `2.4.0`，区分开发依赖精确锁定与 peerDependencies 下界范围，并维护 `CHANGELOG.md`。
5. 在 DSH `0.3.0-rc.3` 真实宿主上完成插件安装与装载验证。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js >= 24.9；宿主 `@deepseek-ai/dsh` `0.3.0-rc.2` 构建对齐、`0.3.0-rc.3` 实机验证

**Primary Dependencies**: `@deepseek-ai/dsh-home-paths`、`dsh-llm`、`dsh-session`、`dsh-session-store`、`dsh-skill`、`@deepseek-ai/cordis`

**Storage**: N/A

**Testing**: Vitest code/dist 测试、`pnpm format && pnpm check && pnpm build`、真实宿主装载验证

**Target Platform**: DSH 0.3.0 系列宿主（Windows/macOS/Linux）

**Project Type**: DSH 插件包

**Performance Goals**: N/A

**Constraints**: 只修改依赖声明、测试、文档与宪章；不改变运行时插件源码；不更新锁文件中的宿主依赖版本

**Scale/Scope**: `package.json`、`tests/dependency-versions.test.ts`、`docs/known-risks.md`、`docs/development.md`、`.specify/memory/constitution.md`、`CHANGELOG.md` 与规格产物

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] **原则 I. 宿主依赖版本**：计划按规格决策 D-003 同步修订原则 I，让 `devDependencies` 保持精确锁定、`peerDependencies` 使用下界范围；修订前按治理规则在 Complexity Tracking 记录用户要求偏离。
- [x] **原则 II. 测试同步（不可协商）**：更新 `tests/dependency-versions.test.ts` 覆盖开发依赖精确锁定、peerDependencies 下界与 `minimumReleaseAgeExclude` 校验，并执行 `0.3.0-rc.3` 实机装载验证。
- [x] **原则 III. 文档结构**：更新 `docs/known-risks.md` 与 `docs/development.md`，同步修订 `.specify/memory/constitution.md` 与 `CHANGELOG.md`，信息按归属维护。
- [x] **原则 IV. 质量门禁**：实现后运行 `pnpm format && pnpm check && pnpm build`。
- [x] **原则 V. 公开引用**：全部跟踪文件只使用公网 URL 与仓库内路径。

*Phase 1 设计后复检：全部原则通过；原则 I 在宪章修订完成后无偏离，修订前偏离按用户要求记录在 Complexity Tracking。*

## Project Structure

### Documentation (this feature)

```text
specs/056-relax-peer-deps/
├── spec.md
├── checklists/requirements.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/plugin-manifest.md
├── quickstart.md
└── tasks.md              # Phase 2 由 /speckit-tasks 生成
```

### Source Code (repository root)

```text
package.json                         # peerDependencies 改为 >=0.3.0-rc.2
tests/dependency-versions.test.ts    # 拆分 devDependencies 与 peerDependencies 校验
docs/known-risks.md                  # 记录宿主 API 不匹配风险与实机验证要求
docs/development.md                  # 更新依赖版本测试说明
.specify/memory/constitution.md      # 修订原则 I
CHANGELOG.md                         # 记录本次变更
```

**Structure Decision**: 本次只改依赖声明、测试、文档与宪章，不新增源码模块。

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --- | --- | --- |
| 原则 I 要求 `@deepseek-ai/dsh-*` 依赖锁定确切版本，与 `peerDependencies` 使用 `>=0.3.0-rc.2` 冲突 | 用户要求（规格决策 D-003）：放宽 peerDependencies 并同步修订原则 I | 仅维持精确锁定会让新宿主拒绝加载已发布插件 |
