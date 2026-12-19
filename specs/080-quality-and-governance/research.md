# Phase 0 Research: 插件测试重构与 Spec 宪章治理

**Feature**: `test/080-quality-and-governance` | **Date**: 2026-12-19

## R1. 全仓 56 个测试与辅助文件处置矩阵

### 1. 直接删除的文件（共 11 个）

| 文件 | 处置 | 理由 |
| --- | --- | --- |
| `tests/gui-up.test.ts` | 删除 | 测试开发 skill shell 脚本，非插件行为，依赖本机 bash |
| `tests/sync-main.test.ts` | 删除 | 测试仓库 git worktree shell 脚本，非插件行为，拖慢 `test:code` |
| `tests/worktree-extension.test.ts` | 删除 | 测试仓库 git worktree shell 脚本，非插件行为，拖慢 `test:code` |
| `tests/release-archive.test.mjs` | 删除 | 测试发布归档脚本，非插件行为（D-001） |
| `tests/metadata.test.ts` | 删除 | README 标点正则、文案与静态标题文本测试（D-001） |
| `tests/client-bundle.test.ts` | 删除 | 静态产物标识符匹配与空壳桩执行；产物加载由 DSH 实机验证（D-001） |
| `tests/codex-behavior.test.ts` | 删除 | 仅复述静态提示词常量、子串与词数区间，无函数行为 |
| `tests/client-mobile.test.ts` | 删除 | 仅手搓假 DOM 与假 fetch；手机样式挂载由 DSH 实机验证 |
| `tests/client-status.test.ts` | 删除 | 含虚假通过 bug 且全部为手搓浏览器事件/fetch 轮询；状态轮询与按需装卸由 DSH 实机验证 |
| `tests/status-route.test.ts` | 删除 | 仅测假 `connection.fetch` 路由胶水；状态路由由 DSH 实机验证（D-002） |
| `tests/support/primitives.ts` | 删除 | 仅供已移除的 `renderToStaticMarkup` 静态渲染测试使用，同步删除 `vitest.config.ts` 中对应 alias |

### 2. 重构为纯函数输入输出与边界测试的文件（共 32 个）

#### 后端函数单元测试

| 文件 | 改造要点 |
| --- | --- |
| `tests/row-status.test.ts` | 保留并补强：`resolveRowStatuses` 的各种 loader 条目组合、精确 id 与组前缀 `:id` 优先级、disabled/fiber 状态边界、缺失 loader |
| `tests/sweeper.test.ts` | 保留并补强清理执行函数的正常、非法 id、`keepIds`、延后、超上限截断与失败计数边界；移除任何假 HTTP 路由胶水 |
| `tests/restart.test.ts` | 只保留纯规划函数（端口推导、计划参数生成、错误分类）的输入输出与边界测试；移除假 `connection.fetch` 路由与重型 mock |
| `tests/reasoning-reset.test.ts` | 保留失败分类、去推理块、消息投影与每步一次计数纯逻辑边界测试；移除常量复述，确保不测 mock 自身 |
| `tests/claude-skills.test.ts` | 保留项目根查找、frontmatter 解析、技能过滤与目录扫描纯函数/隔离临时目录边界测试；删除 `DEFAULTS` 常量复述 |
| `tests/mobile.test.ts` | 改为纯 CSS 宽度替换函数/渲染函数对各类宽度输入与边界（默认值、极值、非法值、多占位符）的输出测试，删除全局 `vi.mock('node:fs/promises')` 与假路由胶水 |
| `tests/official-features-state.test.ts` | 删除常量复述，补强 `FIBER_LOADING`、禁用/缺失/组前缀状态推导边界 |
| `tests/official-features-patch.test.ts` | 保留隔离临时目录的 YAML 补丁读写与注释保留测试，补强非法/空 YAML、条件行保护与重复 id 边界 |
| `tests/official-features-queue.test.ts` | 改用显式 Deferred 异步栅栏替代真实 `setTimeout(20)`/`setTimeout(1)`，覆盖串行执行与异常后队列恢复 |
| `tests/official-features-route.test.ts` | 删除假路由与假 `pluginManager` 状态机；若模块内有纯参数校验/响应构造逻辑则抽测纯函数，否则整体删除该文件（HTTP 通信交 DSH 实机） |
| `tests/compaction-config.test.ts` | 只保留压缩参数校验、规范化与快照解析纯函数的多样输入输出与边界测试；移除假路由胶水与死选项 |
| `tests/slim-tool-schema.test.ts` | 聚焦 Schema 参数裁剪转换函数对各类 schema（嵌套、required 含被删字段、PTC、缺失字段、幂等）的输入输出与边界；移除常量复述与未用死选项 |
| `tests/change-workdir.test.ts` | **删除测 mock 自身去重逻辑的用例**与描述标点正则；聚焦路径解析与工作区边界校验（相对路径、越界、跨平台 POSIX/Windows/MSYS 显式样本输入、符号链接解析纯逻辑）与 `stripWorkdirFromDescription` 的真实行为输入输出 |
| `tests/agent-optimization.test.ts` | **修复 6 处 `\b` 未转义 Windows 路径 bug**；删除常量复述、无意义 `typeof apply` 与过度 mock 子能力的壳测试；聚焦配置规范化、默认值合并、volatile 解包与边界输入 |
| `tests/tool-change-coordinator.test.ts` | 保留微任务合批、自写入屏蔽、异常恢复与代理身份归一测试，补强监听器抛错隔离与共享影子状态边界 |
| `tests/agent-optimization-probe.test.ts` | 删除依赖生产 25ms `setTimeout` 的假 HTTP 路由测试；仅保留探针状态机/快照聚合/参数校验纯函数的确定性输入输出测试（HTTP 路由由 DSH 实机测试） |
| `tests/job-background-wait.test.ts` | 删除 7 行静态提示词常量全文复述；聚焦提示词替换逻辑与 `job_output` 参数/描述转换函数的输入输出边界 |
| `tests/lite-preset.test.ts` | 删除静态读 `cordis.patch.yml`/`package.json` 复述与伪 `it.each` 3 平台测试；仅保留 `registerLite` 注册/注销逻辑对各类配置输入的边界测试 |
| `tests/lite-send-message.test.ts` | 删除常量与英文文案复述；将 3 个裸 `rejects.toThrow()` 改为精确错误分支断言，聚焦参数校验与转发逻辑边界 |
| `tests/bash-instead-of-pwsh.test.ts` | 删除 `BASH_DESCRIPTION` 文案子串断言与真实 `setTimeout(5)`；聚焦沙箱模式分流、命令包装与错误提示拼接纯逻辑的输入输出与边界 |
| `tests/bash-instead-of-pwsh-probe.test.ts` | **删除直接调用本机真实 `probeGitBash()` 的环境依赖用例**；保留并补强依赖注入下的全部探测顺序、WSL/rubash 排除、版本解析边界测试 |
| `tests/sidebar-file-tools-host.test.ts` | 删除死代码 `fs`/`getStoredConfig` 与假 HTTP 路由；聚焦 `file-io.ts` 读写、版本冲突检测、编码/二进制拒绝与 `HostFsLike` 适配器输入输出边界 |
| `tests/sidebar-file-ops-host.test.ts` | **修复 `parseUriListToPaths` 弱断言（断言解码后路径值）**，移除软链接失败静默跳过与假 HTTP 路由；聚焦文件增删改查、路径校验、重名冲突与剪贴板解析函数的确定性输入输出与边界 |

#### 前端纯逻辑函数单元测试（零假 DOM、零 `renderToStaticMarkup`、零 CSS 字符串匹配）

| 文件 | 改造要点 |
| --- | --- |
| `tests/client-chunk-loader.test.ts` | 保留并补强并发去重、缓存、失败重试与缺失加载器报错边界 |
| `tests/client-editor-comment.test.ts` | 保留基于真实 `@codemirror/state` + Lezer 语法树的注释变换输入输出与边界测试 |
| `tests/client-language-loader.test.ts` | 删除 45 行复制的 `MockEditorView`；聚焦 10 种语言分包映射、后缀识别、加载去重与代次竞态纯逻辑 |
| `tests/client-editor-shortcut-host.test.ts` | 删除手搓假元素 `FakeElement`；仅保留快捷键映射、作用域匹配规则等纯函数测试（DOM 焦点交互由 DSH 实机验证） |
| `tests/client-selection-info.test.ts` | 删除 `readFileSync` 读 README/locale、删除 `MockEditorView`、删除 `renderToStaticMarkup` 与 CSS 正则；聚焦 `selection-info.ts` 码点计数、多行/空选区/代理对/CRLF 等纯函数输入输出与边界 |
| `tests/client-sidebar-text-quote.test.ts` | 删除 `QUOTE_POPOVER_STYLE_CSS` 与重复 `makeHost`/`makeInput` 胶水；聚焦引用格式解析、行列换算、Markdown 源码反查、弹窗坐标计算与脏状态判断纯函数边界 |
| `tests/client-sidebar-hover-mention.test.ts` | 删除 137 行手搓 `FakeNode`/`makeFakeDocument` 与 13 条 CSS 字符串匹配；仅保留 `@` 提及拼写、路径格式化与热区几何计算纯函数边界 |
| `tests/client-sidebar-file-tools.test.ts` | 删除 6 套碎片假 DOM/Observer、所有 CSS 常量断言、绕过 `ctx.inject` 的伪测试与自指 `loadSpy`；仅保留 `SidebarDraftStore`、`line-diff`、frontmatter/CSV 解析与纯转换函数测试 |
| `tests/client-sidebar-file-ops.test.ts` | 删除两套手搓假 DOM、27 条 CSS 像素断言、5 次重复菜单桩、`renderToStaticMarkup`、全局 `fetch` stub；仅保留路径规范化、重命名默认选区、粘贴来源决策、草稿路径迁移、删除警告格式化等纯函数边界 |
| `tests/client-sweeper.test.ts` | 删除 `renderToStaticMarkup` 与 `triggerStyle` 常量复述；聚焦保护链/环引用/待清理集合计算纯函数边界 |
| `tests/client-restart.test.ts` | 删除 tautology `request` 用例、`renderToStaticMarkup` 与 `triggerStyle` 复述；聚焦状态机 reducer 全部状态转换与非法转移边界 |
| `tests/client-official-features.test.ts` | 删除 `renderToStaticMarkup`、`expect(vi.fn).toBeDefined()`、字典重复校验与历史功能否定断言；聚焦 `panelState`、`errorKey` 与 `toggleAndSettle` 状态收敛纯逻辑边界 |
| `tests/client-agent-optimization.test.ts` | 删除 `renderToStaticMarkup` 与重复字典校验；聚焦配置草稿构造与差异 patch 计算纯函数边界 |
| `tests/client-compaction-config.test.ts` | 删除 `renderToStaticMarkup` 与重复字典校验；聚焦参数解析、校验与状态转换纯函数边界 |
| `tests/client-perf-optimization.test.ts` | 删除手搓 `makeDocument`、CSS 字符串断言与 4 段 `console.warn` 原文匹配；聚焦纯属性保护/目标对象修改函数的边界测试（若纯函数极薄则精简至核心行为） |

### 3. 精简与修复的最小发布防线及基础设施（共 5 个）

| 文件 | 改造要点 |
| --- | --- |
| `tests/package-pack.test.ts` | 删除 `readFileSync('dist/client.js')` 字符串匹配与跨用例缓存污染；改为基于 `package.json` `exports` + `tsdown.config.ts` 动态派生全部必须进包的入口与前端分包，失败时直接列出缺失文件集合 |
| `tests/dependency-versions.test.ts` | 用 `yaml.parse` 替换手写逐行正则解析 `pnpm-workspace.yaml` |
| `tests/support/dist-freshness.ts` | 由 `package.json` `exports` 与 `tsdown.config.ts`（或共享构建清单）动态派生全部 `.mjs`、`.d.ts` 与 `dist/client*.js` 产物，消除 8 个宿主入口与 24 个前端分包漏检 |
| `tests/dist-freshness.test.ts` | 复用 `dist-freshness.ts` 导出的检查逻辑，消除清单双写，补强嵌套源码与固定配置文件过期边界 |
| `tests/pack-report.test.ts` | 保留并补强多包对象、非法元素过滤与空输入边界 |
| `tests/helpers.ts` | 删除 3 个零引用死函数（`makeMessage`、`textBlock`、`volatile`）、删除残留的 `demoEnabled` 客户端配置表单桩与未实现的 `_setSessions` 注释，仅保留少量真正被后端纯逻辑/工具注册单测复用的最小辅助工具 |

## R2. 产物新鲜度单一事实源设计

- **Decision**: 在 `tsdown.config.ts` 导出 `HOST_ENTRIES` 与 `CLIENT_CHUNK_FILES`（或通过 `package.json` `exports` + 读取 `tsdown.config.ts` 导出的清单），让 `tests/support/dist-freshness.ts` 与 `tests/package-pack.test.ts` 直接引用同一份事实源。
- **Rationale**: 彻底消除三处手工维护 40+ 文件清单导致的漏检与同步 drift。
- **Alternatives Considered**: 扫描 `dist/` 目录文件。被拒因为无法发现“本该生成却缺失”的产物。

## R3. 完全隔离的 DSH 实机测试环境架构

- **Decision**: 重构 `.dsh/skills/real-device-test/scripts/`，强制建立四重隔离：
  1. **版本对齐与独立宿主**：从仓库 `package.json` 的 `devDependencies` 读取 `@deepseek-ai/dsh-*` 锁定版本（校验所有 `@deepseek-ai/dsh-*` 版本一致），将同版本 `@deepseek-ai/dsh@<version>` 独立安装到临时缓存目录（默认 `${TMPDIR:-/tmp}/dsh-rdt-host/dsh-<version>`，可通过 `RDT_HOST_CACHE` 指定），禁止复用全局 `dsh`，禁止改动用户全局 npm/pnpm 目录。
  2. **独立 `DSH_HOME`**：为每次实机测试建立完全隔离的 `DSH_HOME`（默认 `${TMPDIR:-/tmp}/dsh-rdt-runs/<profile>/dsh-home`），所有命令（`dsh plugin add`、`run-test.mjs`、`gui-up.sh`）均显式导出该 `DSH_HOME`，绝不读写用户 `~/.dsh`。
  3. **独立测试工作区（严禁项目仓库）**：在隔离运行目录下创建 `<run-root>/test-workspace/`，自动生成可安全读写/重命名/删除的测试样本文件（如 `sample.md`、`hello.ts`、`config.json`、`notes.txt`、`sub/nested.txt`）。`register-workspace.mjs` 强制校验目标工作区路径不是仓库目录或其任意子目录，否则立即报错退出。
  4. **干净生命周期与端到端覆盖**：
     - `run-test.mjs` 更新 `ROWS` 包含全部 11 行（根行 + 10 个功能行，补齐 `perf-optimization`）。
     - `gui-up.sh` 记录独立 `GUI_PID` 到 `<profile-dir>/gui.pid`，支持精确清理自己启动的测试 GUI 进程而不触碰用户进程。
     - `browser-test.mjs` 扩展覆盖：全部功能行状态路由、`/sweep`、`/restart/info`、`/mobile.css`、`/official-features`、`/compaction-config`、`/agent-optimization/probe`、`/sidebar-file-tools` 文件读取/写入与 `/ops/*` 增删改查路由；前端真实交互覆盖侧栏扫帚弹层与二次确认、重启确认框打开与取消、官方插件配置与压缩参数面板渲染及切换、Agent 优化配置面板交互、手机视口样式、侧栏文件树悬停 `@` 提及/新建/重命名/删除/打开编辑/选区信息展示/文本引用与控制台零错误。
- **Rationale**: 彻底解决现行 `setup-env.sh` 写入 `~/.dsh`、读取不存在的 `dsh-agent`、复用全局 `dsh` 与将项目仓库本身注册为工作区的四处隐患，同时真实承接前端与前后端通信行为回归。

## R4. 宪章 v3.0.0 与 Spec 流程闭环修订设计

- **Decision**:
  1. **`.specify/constitution.md`（2.5.0 → 3.0.0，MAJOR 修订）**：
     - 重定义原则 II「测试原则（不可协商）」：
       - 只测试插件行为；禁止对 `README.md`、shell 脚本、文案/标点、CSS 源码字符串、提示词/默认值原文复述与历史删除功能名编写测试。
       - 单元测试（`test:code`）聚焦插件函数对各类输入的输出情况与边界处理；禁止假 DOM、`renderToStaticMarkup` 冒充交互、假 HTTP 路由胶水与测 mock 自身。
       - 单元测试不对运行环境做任何假设（禁止本机软件探测、外部 shell/git 依赖、条件静默跳过与真实短延时时序）。
       - 前端展示/交互与前后端通信 MUST 由真实 DSH 加载插件执行隔离实机测试（使用与插件依赖同版本的独立 `@deepseek-ai/dsh`、独立 `DSH_HOME`/profile/workspace、严禁使用项目目录作为工作区）。
       - 发布包内容由 `package-pack` 回归；`dsh` 版本变更后 MUST 提醒实机验证。
     - 更新原则 IV「质量门禁」：日常开发用 `pnpm check`，交付与合并前 MUST 通过 `pnpm format && pnpm run full-check`。
  2. **4 份 `.specify/templates/*`**：
     - `spec-template.md`：在 `User Scenarios & Testing` 标注验证分层（`[Unit: Function I/O]` / `[Real-Device: DSH]`）。
     - `plan-template.md`：新增 `## Test Strategy & Verification Plan` 专节（函数输入输出边界清单 + DSH 实机场景清单 + 隔离约束），细化 `Constitution Check` 原则 II 逐条核查项，修正过时的 `tests/contract|integration|unit` 占位树。
     - `tasks-template.md`：彻底删除全部 `Tests are OPTIONAL` 措辞；要求函数边界测试与（涉及前端/通信时）DSH 实机验证任务绑定具体 User Story，收尾阶段固定包含「测试质量审查」与 `pnpm format && pnpm run full-check`。
     - `checklist-template.md`：明确需求质量清单与实现期测试质量门禁的分工。
  3. **`.dsh/skills/speckit-*`**：
     - `speckit-specify` / `speckit-clarify`：明确区分函数单测与 DSH 实机验证范围。
     - `speckit-plan`：要求产出 `Test Strategy & Verification Plan` 并逐项核查原则 II，不得一句 PASS 敷衍。
     - `speckit-tasks`：删除全部 `Tests are OPTIONAL` / `if requested`，强制生成函数边界测试与必要的 DSH 实机验证任务，禁止生成文本/脚本/假 DOM 测试任务。
     - `speckit-analyze`：新增测试反模式审查 Pass（拦截 README/脚本/文本复述/假 DOM/假路由/环境假设测试任务），触犯原则 II 记为 `CRITICAL`。
     - `speckit-implement`：移出将单元测试归入 Polish 的过时指引；在 Step 9 增设强制测试质量审查门禁（逐条核对宪章原则 II 五项条款）并运行 `pnpm format && pnpm run full-check`；涉及前端或前后端通信时核查隔离 DSH 实机验证。
     - `speckit-converge`：将违反宪章原则 II 的测试（文本/脚本/假 DOM/环境假设）识别为 `contradicts` 并生成整改任务。
     - `speckit-constitution`：修订后扫描 `.specify/templates/` 与 `.dsh/skills/speckit-*` 的冲突表述并列入 `Follow-up TODOs`。
     - `speckit-worktree-finish`：修正过时注释，将交付前门禁统一为 `pnpm format && pnpm run full-check` 并核查必要实机验证结论。
  4. **`AGENTS.md` 与 `docs/development.md`（遵守宪章原则 III 单一归属）**：
     - `AGENTS.md`：明确涉及代码/前端/测试变更时 `speckit-analyze` 改为必做，交付门禁统一引用宪章原则 IV。
     - `docs/development.md`：重写 `## 测试` 与 `## 实机验证` 节，作为唯一的测试分层与实机隔离操作指南，链接指向宪章原则 II 而非复述。
