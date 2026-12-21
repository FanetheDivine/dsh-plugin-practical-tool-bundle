# Research: 简洁模式系统提示词文件引用格式

## Repository Findings

- `src/codex-behavior/prompts.ts` 定义简洁模式（`lite` 预设）的五段静态英文行为约束提示词：`SCOPE_AND_CHANGES`、`ACTIONS_AND_RISK`、`EXECUTION_AND_DECISIONS`、`VERIFICATION_AND_HONESTY`、`COMMUNICATION`。
- `src/codex-behavior/index.ts` 将五段按固定段序 `100`、`110`、`120`、`130`、`140` 注册为 `codex:scope-changes`、`codex:actions-risk`、`codex:execution-decisions`、`codex:verification-honesty`、`codex:communication`。
- 五段当前总计 673 英文词，其中 `codex:communication`（order `140`）承载回复格式与表达规范，当前为 94 词。
- `tests/codex-behavior.test.ts` 验证插件名、依赖、五段段名与段序、非空、不含 `{{` 插值与禁用品牌名、总词数处于 `(500, 700]` 区间以及卸载释放 5 次。
- `.specify/constitution.md` 原则 II 规定单元测试禁止断言提示词原文，只验证插件行为、注册契约与边界约束。
- DSH 宿主前端渲染包 `@deepseek-ai/dsh-client-ui-primitives`（`src/client/markdown/file-link.ts` 与 `src/client/markdown/render.tsx`）的本地文件链接解析行为如下：
  - 仅标准 Markdown 链接 `[label](destination)` 会进入本地文件链接解析并渲染为可点击跳转的 `MarkdownFileLink` 控件。
  - `parseFileLink` 接受文件系统绝对路径（POSIX `/...` 或 Windows `X:/...`、`X:\...`），并通过 `#L<n>` 与 `#L<n>-L<m>` 片段解析目标行号，点击后调用 `openFile(path, { line })` 在侧栏打开文件并定位到起始行。
  - `parseFileLink` 会拒绝可按 URL 解析且不具备显式文件系统前缀的 `file://` 协议链接，直接写文件系统绝对路径才可被宿主识别为可点击文件链接。
- `docs/how-it-works.md`、`docs/development.md` 与 `CHANGELOG.md` 记录简洁模式与 `codex-behavior` 的行为说明。

## Technical Decisions

### Decision 1: 提示词归属与措辞设计

- **Decision**: 在 `src/codex-behavior/prompts.ts` 的 `COMMUNICATION`（`codex:communication`，order `140`）中追加一条 22 词静态英文规则：
  `- Reference files as Markdown links using absolute filesystem paths without file:// and GitHub line fragments when citing lines: [label](/abs/path#L10) or [label](/abs/path#L10-L20).`
- **Rationale**:
  - `codex:communication` 负责回复呈现与沟通格式，放于该段符合五段职责划分。
  - 五段总词数由 673 词增至 695 词，保持在既定 `(500, 700]` 词预算内。
  - 明确禁用 `file://` 并示范 `#L10` / `#L10-L20`，与 `@deepseek-ai/dsh-client-ui-primitives` 的 `parseFileLink` 完全对齐。
  - `/abs/path` 仅作占位符示例，符合宪章原则 V（公开引用）。
- **Alternatives considered**:
  - 新增第六个提示词段：增加段落注册与文档维护面，且破坏既有五段结构。
  - 放宽单测 700 词上限并写长段落示例：增加每轮系统提示词 token 开销，简短祈使句配双示例已足够清晰。

### Decision 2: 测试与验证边界

- **Decision**: 保持 `tests/codex-behavior.test.ts` 与 `tests/lite-preset.test.ts` 现有纯行为与预算边界测试，不添加提示词原文断言；通过 `pnpm format && pnpm run full-check` 完成类型检查、lint、源码单测、产物构建与打包测试。
- **Rationale**: 遵守宪章原则 II，禁止对提示词原文编写字面断言；本次变更仅修改静态文本常量，不改变前端 UI、宿主装载或 HTTP 通信。
- **Alternatives considered**:
  - 在 `tests/codex-behavior.test.ts` 增加正则匹配新增英文句：直接违反宪章原则 II，予以拒绝。

