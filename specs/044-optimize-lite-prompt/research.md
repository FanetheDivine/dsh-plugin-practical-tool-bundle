# Research: 优化简洁模式系统提示词

## R-001 行为提示词段落结构与段序定位

- **Decision**: 在现有预设子行 `src/codex-behavior/` 内注册 5 个独立 `systemPrompt.section`，段序依次为 `100`、`110`、`120`、`130`、`140`：
  1. `codex:scope-changes`（order `100`）→ `SCOPE_AND_CHANGES`
  2. `codex:actions-risk`（order `110`）→ `ACTIONS_AND_RISK`
  3. `codex:execution-decisions`（order `120`）→ `EXECUTION_AND_DECISIONS`
  4. `codex:verification-honesty`（order `130`）→ `VERIFICATION_AND_HONESTY`
  5. `codex:communication`（order `140`）→ `COMMUNICATION`
- **Rationale**:
  - 宿主系统提示词组装按 `order` 升序排列：身份句（`persona`）位于前部，工具指引段位于较高段序（500/900 起）。order `100`–`140` 稳定位于身份句之后、所有工具指引段之前，不会与宿主内置段号碰撞。
  - 拆分 5 段按主题独立注册，单段职责清晰，也便于单元测试逐段校验与后续按需调整。
  - 保留子行 id `codex-behavior`、模块路径 `dsh-plugin-practical-tool-bundle/codex-behavior` 与 `dist/codex-behavior.mjs` 出口，零破坏既有 `cordis.patch.yml`、`package.json`、`tsdown.config.ts` 与产物清单。
- **Alternatives Considered**:
  - 合并为单个 648 词的大 section：难以针对单一约束维度定位或覆盖，且与原 `SECTIONS` 数组多段注册模式不一致。
  - 重命名模块为 `lite-behavior`：会连带改动 `package.json` exports、`cordis.patch.yml`、`tsdown.config.ts`、`tests/package-pack.test.ts`、`tests/dist-freshness.test.ts` 与 `tests/lite-preset.test.ts`，收益为零且破坏既有导入兼容。

## R-002 与宿主保留模块及其他功能行的去重边界

- **Decision**: 5 段行为约束严格只写跨模型、跨载体通用的行为规则，不包含具体工具名（如 `read`/`edit`/`bash`/`job_output`）、外部 harness 专有机制（如 `<system-reminder>`、hooks、`file_path:line_number`）、模型名、品牌名与 `{{...}}` 插值。
- **Rationale**:
  - 简洁模式已挂载官方工具模块及本包的 `job-background-wait`、`bash-instead-of-pwsh`、`slim-tool-schema`、`lite-send-message`，它们各自维护工具协议提示段。
  - 保持行为层与工具层正交，避免重复提示浪费 token，也避免工具演进时行为段失真。
- **Alternatives Considered**:
  - 在行为段内同时重复专用工具优先或后台任务等待规则：会与宿主 `tool:fs`、`tool:jobs` 及 `job-background-wait` 重复或产生措辞分歧。

## R-003 浏览器端到端实测策略

- **Decision**: 使用仓库既有 `.dsh/skills/real-device-test/` 隔离 profile 工作流（链接安装当前 worktree、启用 `rdt-mock` provider 将每次请求体写入 `requests.jsonl`、启动真实 DSH Web GUI），由 Playwright 打开浏览器进入 GUI，新建「简洁模式」会话并连续发送两轮消息，验证：
  1. 浏览器中能选中「简洁模式」新建会话并收到两轮回复，控制台无 `console.error` 与 `pageerror`。
  2. `requests.jsonl` 中两轮请求的 `system` 提示词均包含 5 段方案 A 英文全文，顺序严格为 `Scope and changes` → `Actions and risk` → `Execution and decisions` → `Verification and honesty` → `Communication`，且位于身份句之后、工具指引之前。
  3. 两轮请求的系统提示词前缀逐字完全一致，且不含 `{{` 或模型名插值。
  4. 工具清单保持 16 个预设工具（含宿主全局行时按实际断言），无加载错误。
  5. 实测完成后写出 `specs/044-optimize-lite-prompt/real-device-report.md`，终止 GUI 进程并删除临时 profile 目录。
- **Rationale**:
  - 隔离 profile + mock provider 既跑通完整真实 DSH 宿主装载、预设组合、系统提示词组装与浏览器交互链路，又确定性捕获发往模型的原始请求体，不依赖外部网络或消耗真实 API 额度，且完全不污染用户日常 DSH profile。
- **Alternatives Considered**:
  - 仅跑 vitest 单元测试：无法验证真实 DSH 宿主挂载 `preset-lite`、拼装 `systemPrompt` 与浏览器会话创建链路，不满足用户「改动完成后在浏览器上实测」的要求。
