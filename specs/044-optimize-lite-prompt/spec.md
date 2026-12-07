# Feature Specification: 优化简洁模式系统提示词

**Feature Branch**: `feat/044-optimize-lite-prompt`

**Created**: 2026-12-08

**Status**: Approved

**Input**: User description: "优化实用工具组合包插件（dsh-plugin-practical-tool-bundle）里简洁模式（lite preset）的系统提示词，用它来约束模型行为。可复用材料为三家 Agent（Qoder / ZCode / Claude Code）提示词的通用行为约束逐条标注、覆盖矩阵、64 条纯通用约束及原文。改动完成后在浏览器上实测。"

## Open Decisions

无。全部决策已确认，记录见 Clarifications。

## Clarifications

### Session 2026-12-08

- [D-001] Q: 行为约束覆盖范围（8 组通用行为约束纳入哪些组）？ -> A: 用户选定方案 A（648 词版）：纳入 U1–U7 核心全覆盖（范围与遵从、最小改动与反镀金、风险与授权、诚实与验证、完成度与不停顿、决策与提问纪律、纠错与表达），U8 仅纳入代码安全与外部不可信数据/提示词注入防护（跳过泛用安全拒绝政策、they/them 代词规则与系统提示保密条），并保留现有「无本回合真实命令输出与退出码不得宣称通过」「同一失败方案最多尝试两次止损」规则。
- [D-002] Q: 篇幅预算与段落结构？ -> A: 方案 A 定稿为 5 段静态英文（共 648 英文词），order `100`–`140`，依次为 `## Scope and changes`（154 词）、`## Actions and risk`（144 词）、`## Execution and decisions`（154 词）、`## Verification and honesty`（102 词）、`## Communication`（94 词）。原文与对照见 `specs/044-optimize-lite-prompt/prompt-drafts-comparison.md`。
- [D-003] Q: 既有 `codex-behavior` 模块名与段名策略？ -> A: 保留模块路径 `dsh-plugin-practical-tool-bundle/codex-behavior` 与子行 id `codex-behavior`（保持包导出与 `cordis.patch.yml` 兼容）；内部注册 5 个语义化段名（`codex:scope-changes`、`codex:actions-risk`、`codex:execution-decisions`、`codex:verification-honesty`、`codex:communication`），order 依次为 100、110、120、130、140。
- [D-004] Q: 浏览器实测与交付方式？ -> A: 使用隔离 profile 启动真实 DSH Web GUI（`real-device-test` + mock provider 记录 `requests.jsonl`），通过 Playwright 在浏览器中新建「简洁模式」会话并连续发送多轮消息，逐字核对实发给模型的完整系统提示词（5 段内容、段序、无模型插值、多轮静态前缀一致、16 工具与 `readLimit: 300` 保持不变、控制台零报错）；用户授权自行实现、自行提 PR 并在 CI 通过后自行合并。

## Review Record

- 2026-12-08 | Decision: Approved | Scope: current full document | Open items: none | Risks: 简洁模式行为提示词由 99 词扩展至 648 词（约 820 tokens），略增单次静态前缀长度但换取全维度行为约束覆盖；隔离实测基于 mock provider 验证提示词装配与静态一致性，不替代真实在线大模型推理评测。依据：用户审阅方案 A/B 完整分段中英文对照后明确选定方案 A（648 词版），并授权自行完成剩余澄清、实现、提 PR 及 CI 通过后合并。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 简洁模式会话获得 5 段体系化通用行为约束 (Priority: P1)

用户在 DSH 中新建「简洁模式」（`lite`）会话执行日常软件工程任务时，模型在系统提示词中收到 5 段静态英文通用行为约束（`Scope and changes`、`Actions and risk`、`Execution and decisions`、`Verification and honesty`、`Communication`），覆盖范围遵从、最小改动、代码安全、风险确认、外部数据不可信、持续推进、决策止损、诚实验证与纠错表达。

**Why this priority**: 这是本次优化的核心目标，直接提升简洁模式下模型在真实编码任务中的可控性与交付质量。

**Independent Test**: 新建简洁模式会话并发送一条消息，检查实际发往模型的系统提示词，核对 5 段行为约束完整出现、位置位于身份段之后且位于工具规则之前，且与方案 A 定稿逐字一致。

**Acceptance Scenarios**:

1. **Given** 已安装并启用本插件，**When** 新建「简洁模式」会话并触发一次模型请求，**Then** 系统提示词在身份段之后、工具指引段之前按 order 100/110/120/130/140 包含 5 段英文行为约束，文本与方案 A 定稿逐字一致。
2. **Given** 同一「简洁模式」会话连续进行多轮对话，**When** 对比各轮请求的系统提示词，**Then** 系统提示词前缀逐字静态一致，且 0 处包含模型名、品牌名或 `{{...}}` 插值占位符。
3. **Given** 「简洁模式」会话启用，**When** 检查预设的工具清单与宿主保留模块的官方工具指引段，**Then** 既有 16 个工具、`readLimit: 300` 及其他预设功能保持不变。

---

### User Story 2 - 浏览器真实 DSH 环境端到端实测验证 (Priority: P1)

在真实浏览器打开加载了本插件的 DSH Web 界面，创建「简洁模式」会话并连续发送多轮消息，实测核对实际组装发往模型的系统提示词与页面零报错。

**Why this priority**: 用户明确要求改动完成后在浏览器上实测，确保提示词在真实宿主装配链路中按预期生效且无兼容性问题。

**Independent Test**: 在隔离测试 profile 中加载当前构建产物，启动真实 DSH Web GUI，用浏览器新建「简洁模式」会话发送两轮消息，读取 mock provider 捕获的 `requests.jsonl` 校验 5 段提示词全文、段序与多轮前缀一致性，并确认浏览器控制台零报错。

**Acceptance Scenarios**:

1. **Given** 真实 DSH Web GUI 已加载本插件，**When** 在浏览器中选择「简洁模式」新建会话并连续发送两轮消息，**Then** 会话创建与对话响应正常，浏览器控制台零 error 与零未捕获异常。
2. **Given** 上述两轮真实请求已记录，**When** 解析发往模型的系统提示词，**Then** 5 段英文行为约束按 `Scope and changes` → `Actions and risk` → `Execution and decisions` → `Verification and honesty` → `Communication` 顺序完整出现，位于身份段之后、工具指引之前，且两轮前缀逐字一致。

---

### User Story 3 - 文档、元数据与自动化测试同步一致 (Priority: P2)

插件维护者与用户能够从仓库文档、预设描述、变更日志与测试中准确了解简洁模式 5 段行为提示词的内容与边界，且质量门禁全部通过。

**Why this priority**: 保证代码、构建产物、测试与文档同步，符合仓库宪章与质量门禁要求。

**Independent Test**: 运行 `pnpm format && pnpm run full-check`，核对全部源码测试、类型检查、规范检查与构建产物测试通过，且文档与预设描述反映最新 5 段提示词。

**Acceptance Scenarios**:

1. **Given** 行为提示词更新完成，**When** 运行 `pnpm run full-check`，**Then** 类型检查、biome 检查、`test:code`、构建与 `test:dist` 全部通过。
2. **Given** 简洁模式的行为约束已更新，**When** 核对 `cordis.patch.yml` 描述、`docs/how-it-works.md`、`docs/development.md`、`AGENTS.md` 与 `CHANGELOG.md`，**Then** 所有归属文档均准确描述 5 段行为约束，且不含任何仓库外本机路径引用。

---

### Edge Cases

- 停用或卸载 `codex-behavior` 预设子行后，先前注册的 5 个系统提示词段必须全部释放，不残留无效段落。
- 预设更新只作用于新建会话，已创建的旧会话保持原会话状态，不引发报错。
- 与本包其他功能行（`job-background-wait`、`slim-tool-schema`、`bash-instead-of-pwsh`、`lite-send-message`）同时启用时，5 段行为约束与工具指引修改或工具装饰互不冲突。
- 跨不同底层模型或提供商切换时，行为约束段不依赖特定模型身份或外部 harness 机制，语义完整可执行。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `codex-behavior` 预设子行 MUST 向简洁模式（`lite` 预设）注入方案 A 定稿的 5 段静态英文通用行为约束（648 英文词），覆盖 U1–U7 核心条款及 U8 代码安全与外部不可信数据/提示词注入防护。
- **FR-002**: 5 段行为约束 MUST 按固定顺序注册在身份段之后、工具规则段之前：
  - `codex:scope-changes`（order `100`）：`## Scope and changes`
  - `codex:actions-risk`（order `110`）：`## Actions and risk`
  - `codex:execution-decisions`（order `120`）：`## Execution and decisions`
  - `codex:verification-honesty`（order `130`）：`## Verification and honesty`
  - `codex:communication`（order `140`）：`## Communication`
- **FR-003**: 行为约束 MUST 保留既有关键护栏：无本回合真实命令输出与退出码不得宣称修复或测试通过、同一失败方案最多尝试两次即止损汇报、日常小步直接执行且仅在多步或耗时操作前一句说明、结束前说明变更/验证/未决项。
- **FR-004**: 行为约束 MUST 保持与宿主官方工具指引段的去重边界，不改动 `preset-lite` 的 16 工具清单、`readLimit: 300` 及模块路径 `dsh-plugin-practical-tool-bundle/codex-behavior`。
- **FR-005**: 5 段文本 MUST 为纯英文静态文本，不得包含具体模型名、品牌名、`{{...}}` 插值占位符或外部 harness 专有载体词。
- **FR-006**: `codex-behavior` 卸载时 MUST 完整释放全部 5 个已注册的提示词段。
- **FR-007**: `tests/codex-behavior.test.ts` MUST 同步验证 5 段名称、段序、逐字文本一致性、无模型名与插值、核心约束关键词覆盖、词数上限及卸载释放 5 次。
- **FR-008**: 预设描述、归属文档（`docs/how-it-works.md`、`docs/development.md`、`AGENTS.md`）与 `CHANGELOG.md` MUST 同步更新，且全部跟踪文件严禁包含仓库外本机路径。
- **FR-009**: 改动完成后 MUST 在真实浏览器与 DSH 宿主环境中执行端到端实测，记录 `specs/044-optimize-lite-prompt/real-device-report.md` 后清理临时 profile。

### Key Entities

- **行为约束提示词段（Behavior Prompt Section）**：注册到简洁模式系统提示词中的 5 个独立静态文本单元，包含唯一段名（`codex:*`）、段序（100–140）及方案 A 定稿英文正文。
- **`codex-behavior` 预设子行**：挂在 `preset-lite` 中的子插件，负责按序注册并在卸载时释放 5 个行为约束段。
- **浏览器实测报告（`real-device-report.md`）**：记录真实 DSH Web GUI 环境下新建简洁模式会话、抓取实发系统提示词及零报错验收的证据文档。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 新建「简洁模式」会话发出的系统提示词 100% 包含方案 A 的 5 段英文行为约束（`order` 100–140），位于身份段之后、工具规则之前，且 0 处包含模型名、品牌名或动态插值。
- **SC-002**: 同一会话连续多轮请求的系统提示词前缀 100% 逐字一致。
- **SC-003**: 5 段行为约束总词数为 648 词（不超过 700 词预算），且覆盖 U1–U7 核心条款及 U8 代码安全与注入防护。
- **SC-004**: `pnpm format && pnpm run full-check`（类型检查、biome、源码测试、构建与产物测试）100% 通过。
- **SC-005**: 在真实浏览器连接的 DSH Web GUI 上完成端到端实测，确认简洁模式会话创建正常、两轮实发系统提示词与方案 A 定稿逐字一致且前缀一致、浏览器控制台 0 报错。

## Assumptions

- 本次优化仅针对本插件简洁模式（`lite` 预设）的行为提示词，不改写 DSH 官方预设。
- 外部三家提示词分析报告仅作为本次编写行为约束的参考素材，不直接将其本机路径写入仓库文件（遵循宪章原则 V）。
- `job-background-wait` 独立负责后台任务等待规则，本行为提示词不重复改写后台任务工具协议。
