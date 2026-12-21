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
