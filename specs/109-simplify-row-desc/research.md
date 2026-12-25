# Research: 精简功能行描述文案

## Repository Findings

- **插件与行元数据位置**（[docs/i18n.md](../../docs/i18n.md)）：
  - 根行元数据位于 `locale/zh.json` 与 `locale/en.json`，保持「让 DSH 变得更好用」 / `Makes DSH easier to use` 不变。
  - 9 个功能行元数据位于 `rows/<row>/locale/zh.json` 与 `rows/<row>/locale/en.json`，均在 `package.json` 的 `exports`（`./<row>/locale/*.json`）与 `files`（`rows`）中声明。
- **用户已确认的中文行元数据（提交 `52342ed`）**：
  - `agent-optimization`：标题改为 `Agent 优化`，描述精简为 `优化所有 Agent 的 tool, prompt等。`。
  - `claude-skills`：标题改为 `Claude Skill`，描述保留 `自动读取项目 .claude/skills 目录中的技能。`。
  - `official-features`：标题保持 `官方插件配置`，描述精简为 `可视化地调整官方插件。`。
  - `perf-optimization`：标题保持 `性能优化`，描述精简为 `优化 DSH 的速度和内存。`。
  - `sidebar-file-tools`：标题保持 `侧栏能力增强`，描述精简为 `优化文件和 shell tab的使用体验。`。
  - `sweeper`：标题改为 `清理会话`，描述精简为 `在侧栏底部批量清理会话。`。
  - `lite-preset`、`reasoning-reset`、`restart`：保持既有中文标题与描述不变。
- **需要同步对齐的英文行元数据与实机测试脚本**：
  - `rows/agent-optimization/locale/en.json`、`rows/claude-skills/locale/en.json`、`rows/official-features/locale/en.json`、`rows/perf-optimization/locale/en.json`、`rows/sidebar-file-tools/locale/en.json`、`rows/sweeper/locale/en.json` 需与中文新标题及精简描述对齐。
  - `.dsh/skills/real-device-test/scripts/browser-test.mjs` 第 1103 行通过 `page.getByRole('button', { name: '配置 Agent优化' })` 打开配置面板，标题改为 `Agent 优化` 后需同步更新为 `'配置 Agent 优化'`。
  - `README.md` 中的功能章节标题 `## Agent优化` 与 `## 加载项目 Claude 技能` 需同步为 `## Agent 优化` 与 `## Claude Skill`。
- **文案与测试约束**：
  - [docs/i18n.md](../../docs/i18n.md)：中英文 `meta` 键集 MUST 一致；英文标题与界面文字采用 sentence case（首词与专有名词大写）；每条说明保持一句话，不含破折号与括号补充解释；不含 U+200B 与 BOM U+FEFF。
  - [.specify/constitution.md](../../.specify/constitution.md) 原则 II：禁止编写断言静态文案或标点风格字面值的单元测试；元数据进包与导出校验由 `tests/package-pack.test.ts`（`pnpm test:dist`）覆盖；Plugins 页渲染效果通过隔离实机验证（`[Real-Device: DSH]`）。

## Technical Decisions

### Decision 1: 以用户提交 `52342ed` 的中文元数据为事实源对齐英文文案与关联引用

- **Decision**: 保留用户提交 `52342ed` 中的全部中文标题与描述原文不改写，仅将 6 个变更行的英文 `locale/en.json`、`README.md` 对应章节标题及 `.dsh/skills/real-device-test` 中依赖旧标题 `'配置 Agent优化'` 的选择器同步对齐。
- **Rationale**: 用户已直接在该分支提交最终中文文案并明确指示自行实现与合并 PR；保持中文原文不变可准确落实用户意图，同时保证中英文对照一致与实机自动化测试通过。
- **Alternatives considered**: 改写中文格式或只改英文描述而不改 `claude-skills` 英文标题与实机脚本选择器 — 改写中文会偏离用户已提交文案，不更新实机脚本选择器会导致 `E3` 用例找不到按钮。
