# Research: 简洁模式系统提示词 Windows 文件链接路径规范

## Repository Findings

- `src/codex-behavior/prompts.ts` 定义简洁模式（`lite` 预设）的五段静态英文行为约束提示词，当前总词数为 695 词。
- `src/codex-behavior/index.ts` 按固定段序 `100`、`110`、`120`、`130`、`140` 注册五段提示词，其中 `codex:communication`（order `140`）承载文件引用格式规则。
- `src/codex-behavior/prompts.ts` 第 49 行当前仅给出 POSIX 路径示例 `[label](/abs/path#L10)` 与 `[label](/abs/path#L10-L20)`。在 Windows 环境下，模型容易仿照前导 `/` 或 `file:///D:/...` 去前缀写法，输出 `/D:/...` 这类无效路径。
- 宿主前端渲染包 `@deepseek-ai/dsh-client-ui-primitives` 的 `src/client/markdown/file-link.ts` 与 `src/client/markdown/windows-path-destinations.ts` 定义了本地文件链接解析行为：
  - `isExplicitFilePath` 识别 `/...`、`./...`、`../...` 以及 Windows 盘符路径 `X:/...`、`X:\...`。
  - `parseFileLink` 会把 `/D:/...` 视作以 `/` 开头的路径并原样传给 `openFile`，在 Windows 文件系统上属于无效路径。
  - Windows 盘符绝对路径必须直接以盘符开头（例如 `C:/path#L10` 或 `C:\path#L10`），才会被宿主正确定位打开。
- `tests/codex-behavior.test.ts` 校验插件名、依赖、五段段名与段序、非空、无 `{{` 插值与禁用品牌名、总词数处于 `(500, 700]` 区间及卸载释放 5 次。
- `.specify/constitution.md` 原则 II 规定单元测试只验证插件行为与边界约束，禁止断言提示词原文；原则 V 规定跟踪文件仅允许公网 URL、仓库内相对路径与占位符路径。
- `docs/how-it-works.md` 与 `CHANGELOG.md` 记录简洁模式及 `codex:communication` 的文件引用规则说明。

## Technical Decisions

### Decision 1: 静态英文提示词措辞与词数控制

- **Decision**: 将 `src/codex-behavior/prompts.ts` 中 `COMMUNICATION` 第 49 行更新为 25 词静态英文规则：
  `- Reference files as Markdown links using absolute paths (no file://) and GitHub line fragments: [label](/abs/path#L10), [label](/abs/path#L10-L20); on Windows omit leading / ([label](C:/path#L10), never /C:/path).`
- **Rationale**:
  - 同时给出 POSIX 示例（`[label](/abs/path#L10)`、`[label](/abs/path#L10-L20)`）、Windows 正例（`[label](C:/path#L10)`）与明确反例（`never /C:/path`），直接消除模型在 Windows 盘符前加前导 `/` 的歧义。
  - 全平台共用同一份静态提示词，延续 `codex-behavior` 五段静态无条件注册设计。
  - 五段总词数由 695 词增至 698 词，保持在 `(500, 700]` 预算内。
  - 示例路径均为占位符（`/abs/path`、`C:/path`、`/C:/path`），符合宪章原则 V。
- **Alternatives considered**:
  - 按 `process.platform` 动态切换提示词文本：破坏静态常量设计，且在远程或跨平台讨论中缺失另一平台规则。
  - 放宽 `tests/codex-behavior.test.ts` 的 700 词上限并增加多行说明：增加每轮系统提示词 token 消耗，简洁单行配正反例已足够清晰。

### Decision 2: 测试与文档同步边界

- **Decision**: 保持 `tests/codex-behavior.test.ts` 与 `tests/lite-preset.test.ts` 既有注册行为、静态约束、词数预算与卸载释放断言；同步更新 `docs/how-it-works.md` 与 `CHANGELOG.md`，执行 `pnpm format && pnpm run full-check` 完成全量回归。
- **Rationale**: 遵守宪章原则 II，禁止编写提示词原文断言；本次仅修改静态提示词文本常量与技术文档，维持现有前端 UI、DOM、宿主装载流程与 HTTP 路由不变。
- **Alternatives considered**:
  - 在 `tests/codex-behavior.test.ts` 新增正则断言匹配 `never /C:/path`：违反宪章原则 II，予以拒绝。
