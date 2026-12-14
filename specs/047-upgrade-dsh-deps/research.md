# Research: 升级 DSH 依赖到 `0.3.0-rc.2`

**Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

## 依赖版本核验

- Decision: 将 `package.json` 的 `peerDependencies` 与 `devDependencies` 中全部 14 个 `@deepseek-ai/dsh-*` 包从 `0.3.0-rc.1` 升级到 `0.3.0-rc.2`。
- Rationale: npm 已发布 `@deepseek-ai/dsh@0.3.0-rc.2`，且本包直接依赖的 `dsh-home-paths`、`dsh-llm`、`dsh-session`、`dsh-session-store`、`dsh-skill`、`dsh-app-boot`、`dsh-client-*` 均已发布 `0.3.0-rc.2`。
- Alternatives Considered: 保持 `0.3.0-rc.1`，但用户明确要求升级到 `0.3.0-rc.2`。

## 非 dsh 的 `@deepseek-ai/*` 依赖

- Decision: 保留现有 `@deepseek-ai/cordis` `~4.2.0` 与 `@deepseek-ai/cordis-plugin-loader` `~1.2.0`。
- Rationale: `@deepseek-ai/dsh@0.3.0-rc.2` 声明 `cordis` `~4.2.0`、`cordis-plugin-loader` `~1.2.0`、`cordis-plugin-include` `~1.2.0`、`schemastery` `~3.20.0`，与现有声明一致；`pnpm install` 后以 `pnpm peers check` 与 `tests/dependency-versions.test.ts` 复核。
- Alternatives Considered: 主动升级非受约束依赖，但目标版本未要求，会扩大升级范围。

## 运行环境

- Decision: 沿用 `docs/known-risks.md` 记录的 Node.js 要求 `^24.22.3 || >=26.13.1`。
- Rationale: `@deepseek-ai/dsh@0.3.0-rc.2` 的 `engines.node` 为 `^24.22.3 || >=26.13.1`，与 `0.3.0-rc.1` 一致。
- Alternatives Considered: 修改 `package.json` 的 `engines.node`，当前无需调整。

## 版本豁免与锁文件

- Decision: 将 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 中全部 `@deepseek-ai/dsh-*@0.3.0-rc.1` 条目改为 `@0.3.0-rc.2`，按 `pnpm install` 实际解析结果补齐新增传递依赖并清理旧版本残留。
- Rationale: `tests/dependency-versions.test.ts` 要求直接依赖与锁文件中每个 `@deepseek-ai/*` 条目出现在豁免列表内，且 `dsh-*` 条目版本与锁定版本一致。
- Alternatives Considered: 只改直接依赖条目，会导致传递依赖受 `minimumReleaseAge` 拦截或测试失败。

## 兼容适配策略

- Decision: 先升级依赖并执行 `pnpm install`，再运行 `pnpm format && pnpm check && pnpm build`，按实际报错适配源码、配置、测试与文档。
- Rationale: 规格 D-001 已确认同步适配接口、预设或前端模块变更；具体受影响点由类型检查与测试结果确定。
- Alternatives Considered: 预先猜测 API 变更，缺乏依据。

## 验证方式

- Decision: 本地全量验证通过后，执行 `real-device-test` 技能在真实宿主完成装载、路由、前端与宿主漂移验证，交付报告并等待用户验收。
- Rationale: 规格 D-002 与宪章原则 II 要求版本变更后在真实宿主验证。
- Alternatives Considered: 仅依赖单元测试，无法覆盖宿主装载链路。
