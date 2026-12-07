# Implementation Plan: 优化简洁模式系统提示词

**Branch**: `feat/044-optimize-lite-prompt` | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/044-optimize-lite-prompt/spec.md`

**Status**: Approved

## Open Decisions

无。全部实现决策已确定并记录在 Clarifications。

## Clarifications

### Session 2026-12-08

- [P-001] Q: 行为提示词升级是否复用 `src/codex-behavior/` 模块与子行 id `codex-behavior`？ -> A: 是，保持模块路径 `dsh-plugin-practical-tool-bundle/codex-behavior`、`package.json` exports 与 `cordis.patch.yml` 子行引用不变，仅更新 `prompts.ts` 与 `index.ts` 为 5 段静态英文注册（order 100–140）。
- [P-002] Q: 浏览器实测脚本如何组织？ -> A: 使用临时隔离 profile + `.dsh/skills/real-device-test/scripts/` 启动真实 DSH Web GUI，执行一次性 Playwright 校验脚本抓取两轮 `requests.jsonl` 与浏览器控制台日志，将结果写入 `specs/044-optimize-lite-prompt/real-device-report.md`，不向仓库提交临时脚本。

## Review Record

- 2026-12-08 | Decision: Approved | Scope: current full document | Open items: none | Risks: 仅变更 `codex-behavior` 提示词内容、对应单测及归属文档，影响面局限在 `preset-lite` 新建会话；遵守全部五项宪章原则。依据：用户已选定方案 A（648 词版）并授权自主完成实现、浏览器实测、提 PR 及 CI 通过后合并。

## Summary

将简洁模式（`preset-lite`）的 `codex-behavior` 预设子行从既有两段（99 词）升级为方案 A 定稿的 5 段静态英文通用行为约束（648 词，order 100–140），全面覆盖 U1–U7 核心行为条款以及 U8 代码安全与外部不可信数据/注入防护，同时保留原有「本回合真实命令输出与退出码」与「失败两次止损」护栏。同步更新单元测试、预设描述、归属文档与变更日志，并通过完整质量门禁与真实浏览器端到端实测验证。

## Technical Context

**Language/Version**: TypeScript（Node.js >= 24.9.0，ESM）

**Primary Dependencies**: `@deepseek-ai/cordis ~4.1.0`、`@deepseek-ai/dsh-* 0.2.2-rc.5`（peer/devDependencies，无新增依赖）

**Storage**: N/A（纯静态常量注册，无持久化状态）

**Testing**: Vitest（`code` 与 `dist` 双 project）、TypeScript `tsc`、Biome、Playwright + 真实 DSH Web GUI 端到端实测

**Target Platform**: DSH 宿主（Windows / Linux / macOS）与 Web 浏览器界面

**Project Type**: DSH 插件包（多宿主入口 + 浏览器入口）

**Performance Goals**: 静态前缀零运行时拼接开销，同一会话多轮系统提示词前缀 100% 逐字一致以保持提示词缓存命中

**Constraints**: 英文静态正文 648 词（<= 700 词预算）；不含模型名、品牌名、`{{...}}` 插值及外部 harness 专有词；全部跟踪文件仅含公网 URL 或仓库内路径

**Scale/Scope**: 修改 `src/codex-behavior/`（2 文件）、`tests/codex-behavior.test.ts`（1 文件）、`cordis.patch.yml` 描述（1 行）及归属文档与 `CHANGELOG.md`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] **Principle I（宿主依赖版本）**：本次不新增或修改任何 `@deepseek-ai/*` 依赖，`package.json` 与 `pnpm-workspace.yaml` 保持锁定一致。
- [x] **Principle II（测试同步）**：同步更新 `tests/codex-behavior.test.ts` 验证 5 段真实注册/释放行为与关键约束规则，继续使用 `tests/helpers.ts` 模拟 `ctx`；执行 `pnpm build` 回归 `test:dist`（含 `package-pack`）；并在真实 DSH 宿主与浏览器上完成端到端实测。
- [x] **Principle III（文档结构）**：按文档归属同步更新 `cordis.patch.yml` 预设描述、`docs/how-it-works.md`、`docs/development.md`、`docs/known-risks.md`、`AGENTS.md` 与 `CHANGELOG.md`，不跨文档复述；文件顶部与常量/函数注释符合一句话规范。
- [x] **Principle IV（质量门禁）**：变更后执行 `pnpm format && pnpm check` 及 `pnpm run full-check`，全部通过后再提交与合入。
- [x] **Principle V（公开引用）**：全部提交文件（含 `specs/044-optimize-lite-prompt/*` 与实测报告）只包含仓库内路径与公网 URL，严禁出现本机绝对路径或外部工作区路径。

*Post-Design Re-Check*：Phase 0/1 产出 `research.md`、`data-model.md`、`quickstart.md` 均已逐条核对上述五项原则，全部通过，无偏离。

## Project Structure

### Documentation (this feature)

```text
specs/044-optimize-lite-prompt/
├── spec.md                       # 需求规格（Approved）
├── checklists/requirements.md    # 规格质量清单（全部通过）
├── prompt-drafts-comparison.md   # 方案 A / B 中英文分段对照（已选定方案 A）
├── plan.md                       # 本文件（Approved）
├── research.md                   # 技术调研结论
├── data-model.md                 # 5 段行为提示词数据结构与校验规则
├── quickstart.md                 # 验证与实测步骤
├── tasks.md                      # 分阶段任务清单（下一阶段生成）
└── real-device-report.md         # 浏览器实测报告（实现阶段产出）
```

### Source Code (repository root)

```text
src/
└── codex-behavior/
    ├── prompts.ts                # 5 段方案 A 静态英文常量
    └── index.ts                  # 注册 5 个 systemPrompt.section（order 100–140）

tests/
└── codex-behavior.test.ts        # 5 段名称、段序、逐字文本、无插值/模型名、规则覆盖、词数上限与释放测试

cordis.patch.yml                  # 更新 preset-lite 描述文案
docs/
├── how-it-works.md               # 更新 codex-behavior 为 5 段行为提示词说明
├── development.md                # 更新测试列表与文件地图中 codex-behavior 说明
└── known-risks.md                # 更新简洁模式行为提示词段数说明
AGENTS.md                         # 更新项目说明中简洁模式行为提示词表述（如适用）
CHANGELOG.md                      # 增加本次优化条目
```

**Structure Decision**: 复用既有 `src/codex-behavior/` 模块结构与 `dist/codex-behavior.mjs` 构建产物入口，不新增包入口或宿主行，变更范围最小化。

## Complexity Tracking

无宪章偏离项。
