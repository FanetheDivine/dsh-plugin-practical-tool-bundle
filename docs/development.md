# 开发

## 本地加载

1. 运行 `pnpm dev`，tsdown 监听 `src/` 并重建 `dist/*.mjs` 与 `dist/client.js`。
2. 在 profile 的 `cordis.patch.yml` 中加入要启用的行：

```yaml
- insert:
    - id: dsh-plugin-practical-tool-bundle-dev
      name: file:///<repo>/dist/index.mjs
    - id: session-sweeper-dev
      name: file:///<repo>/dist/sweeper.mjs
    - id: official-features-dev
      name: file:///<repo>/dist/official-features.mjs
```

- 根行负责前端与状态路由；只加载功能行时没有界面。
- 状态路由按行 id 判断，开发时行 id 需要与 `src/rows.ts` 的 `ROW_IDS` 一致；运行时条目的组路径前缀会被忽略。
- 浏览器验证用 `playwright` 驱动本机 Chrome，脚本见 `.dsh/skills/real-device-test/scripts/`。

## 热更新

在同一文件启用 `hmr` 并监听 `dist`：

```yaml
- id: hmr
  disabled: false
  config:
    root: ["<repo>/dist"]
    ignored: ["**/node_modules"]
```

- 修改补丁后无需重启 DSH，运行中的 profile 会重新应用补丁。
- 插件行指向新路径时同时修改 `id`，确保宿主加载新路径的模块。
- 仓库路径含 `.dsh` 等点目录时，去掉默认的 `**/.*` 忽略规则。

## 构建

`tsdown.config.ts` 有两组构建：

| 构建组 | 入口 | 产物 |
| --- | --- | --- |
| 宿主 | `src/index.ts`、`src/sweeper/index.ts`、`src/reasoning-reset/index.ts`、`src/claude-skills/index.ts`、`src/restart/index.ts`、`src/mobile/index.ts`、`src/perf-optimization/index.ts`、`src/official-features/index.ts`、`src/agent-optimization.ts`、`src/sidebar-file-tools/index.ts`、`src/codex-behavior/index.ts`、`src/lite-send-message/index.ts`、`src/lite-preset.ts` | `dist/<name>.mjs` |
| 浏览器入口与按需分包 | `src/client/index.ts` 与 `tsdown.config.ts` 的 `CLIENT_CHUNKS` | `dist/client.js`、`dist/client.*.js`（共 23 个分包） |

- 宿主构建用对象形式的 `entry`，产物名与 `package.json` 的 `exports` 子路径一一对应。
- `neverBundle: true` 让宿主依赖保持 external；`alwaysBundle: ['yaml']` 只把 yaml 打进产物。
- 浏览器组用 banner/footer/intro 包成 `window.__ModuleLoader__.load({ id, chunk?, deps?, factory })` 闭包工厂，并通过虚拟别名插件将共享状态与 CodeMirror 单例内核定向到 `./client.sft-shared.js` 与 `./client.cm-core.js`。
- 类型声明由 `tsc -p tsconfig.build.json` 生成到 `dist/`。
- 前端 UI 风格与组件复用约束见[宪章](../.specify/constitution.md)原则 VI。

## 前端 UI 链接

前端 UI 里 `a` 标签的 `href` MUST 使用完整 URL，例如 `https://github.com/FanetheDivine/dsh-plugin-practical-tool-bundle`。Desktop 用应用内地址加载页面，相对路径会指向应用地址。

## 环境要求

- Node.js 24.9 及以上，与 DSH 的运行要求一致；CI 使用 Node 24。
- pnpm 11。

## 命令

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 监听并构建 |
| `pnpm build` | 打包、生成类型声明并运行 `test:dist` |
| `pnpm build:types` | 生成 `dist/` 类型声明文件 |
| `pnpm check` | 依次运行类型检查、lint 和 `test:code` |
| `pnpm run full-check` | 依次运行 `check` 与 `build`（含 `test:dist`，与 CI 一致） |
| `pnpm typecheck` | 类型检查 |
| `pnpm lint` | biome 检查 |
| `pnpm lint:fix` | biome 检查并自动修复 |
| `pnpm format` | biome 格式化 |
| `pnpm test:code` | 只运行源码测试 |
| `pnpm test:dist` | 只运行产物测试，要求 `dist` 新鲜 |
| `pnpm run release` | 检查并发布新版本 |

日常本地快速检查用 `pnpm check`；交付与合并门禁为 `pnpm format && pnpm run full-check`，规则见[宪章](../.specify/constitution.md)原则 IV。`test:code` 与 `test:dist` 用于局部验证。

## CI

`.github/workflows/ci.yml` 有两个 job：

| Job | 触发 | 内容 |
| --- | --- | --- |
| `check` | PR、打 tag | Node 24 上运行 `pnpm run full-check` |
| `publish` | 打 tag | 用 OIDC 发布 npm |

- `full-check` 依次运行 `check` 与 `build`：`check` 不读取 `dist`，产物测试在 `build` 末尾执行。
- `publish` 使用 npm Trusted Publishing（OIDC），首次发布前需要把仓库与工作流绑定到 npm 包。

## 测试

| 文件 | 覆盖内容 |
| --- | --- |
| `tests/row-status.test.ts` | 行状态判定优先级、fiber 状态与缺失 loader 边界 |
| `tests/sweeper.test.ts` | 清理会话归档与删除、非法 id、`keepIds`、延后、上限截断与失败计数边界 |
| `tests/restart.test.ts` | 重启计划参数、端口推导、桌面运行态判定与重复请求窗口边界 |
| `tests/reasoning-reset.test.ts` | 推理失败分类、去推理块、消息投影与每步一次计数边界 |
| `tests/claude-skills.test.ts` | 项目根查找、frontmatter 解析、技能过滤与隔离目录扫描边界 |
| `tests/official-features-state.test.ts` | 官方宿主功能目录、loader 匹配优先级、运行态快照推导与 `createFeatureService` 纯 DI 切换服务边界 |
| `tests/official-features-patch.test.ts` | profile YAML 补丁读写、注释保留与非法输入容错边界 |
| `tests/official-features-queue.test.ts` | 串行切换队列的非重叠执行与异常恢复（确定性异步栅栏） |
| `tests/compaction-config.test.ts` | 上下文压缩参数校验、规范化、快照读取优先级与更新边界 |
| `tests/slim-tool-schema.test.ts` | 工具 Schema 参数裁剪、原描述保留、PTC 跳过与卸载恢复边界 |
| `tests/change-workdir.test.ts` | `change_workdir` 跨平台路径解析、工作区越界校验与 `bash`/`pwsh` `workdir` 移除 |
| `tests/agent-optimization.test.ts` | 合并行配置规范化、volatile 解包、能力装配与共享事件合批边界 |
| `tests/tool-change-coordinator.test.ts` | `tools/change` 微任务合批、自写入屏蔽、监听器异常隔离与共享影子能力协调 |
| `tests/agent-optimization-probe.test.ts` | 探针快照聚合、计数重置、方法与环境变量门控及参数校验边界 |
| `tests/job-background-wait.test.ts` | 后台任务提示词替换与 `job_output` 参数/描述转换纯逻辑边界 |
| `tests/lite-preset.test.ts` | 简洁模式注册函数配置校验、重复 id 降级与卸载幂等边界 |
| `tests/lite-send-message.test.ts` | `send_message` 参数校验、身份提示拼装、转发与异常传播边界 |
| `tests/bash-instead-of-pwsh.test.ts` | 本机 Git Bash 执行器包装、沙箱模式分流、错误提示拼接与并发切换边界 |
| `tests/bash-instead-of-pwsh-probe.test.ts` | 依赖注入下的 Git Bash 探测优先级、WSL 与 rubash 排除及版本校验边界 |
| `tests/sidebar-file-tools-host.test.ts` | `file-io` 文本读写、版本乐观锁、`HostFsLike` 适配器与非 UTF-8 拒绝边界 |
| `tests/sidebar-file-ops-host.test.ts` | `file-ops` 路径与名称校验、增删改查/粘贴边界与系统剪贴板 URI 解析 |
| `tests/client-agent-optimization.test.ts` | 前端 Agent 优化配置草稿转换与差异 patch 纯函数边界 |
| `tests/client-official-features.test.ts` | 前端官方功能面板状态收敛、错误映射与 `toggleAndSettle` 边界 |
| `tests/client-compaction-config.test.ts` | 前端压缩参数草稿解析、输入校验与错误映射边界 |
| `tests/client-sweeper.test.ts` | 前端清理会话保护链、环引用防死循环与待清理集合计算边界 |
| `tests/client-restart.test.ts` | 前端重启状态机 reducer 全阶段转换与错误分类边界 |
| `tests/client-perf-optimization.test.ts` | 前端终端标签页 `keepMounted` 属性描述符保护与安全降级边界 |
| `tests/client-chunk-loader.test.ts` | 客户端分包按需加载器并发去重、缓存、失败重试与缺失加载器边界 |
| `tests/client-language-loader.test.ts` | 10 种语言分包映射、后缀识别、并发加载去重与语法树扩展验证 |
| `tests/client-editor-comment.test.ts` | 基于 CodeMirror 状态与 Lezer 语法树的行/块注释变换与边界 |
| `tests/client-editor-shortcut-host.test.ts` | 注释快捷键绑定解析与无 DOM 降级边界 |
| `tests/client-selection-info.test.ts` | 选区 Unicode 码点计数与 1-based 行列范围格式化边界 |
| `tests/client-sidebar-hover-mention.test.ts` | `@` 提及路径拼写、引用芯片载荷与热区几何命中纯函数边界 |
| `tests/client-sidebar-text-quote.test.ts` | 文本引用序列化/解析、行列换算、Markdown 源码反查、浮窗坐标与跳转协调纯逻辑 |
| `tests/client-sidebar-file-tools.test.ts` | `SidebarDraftStore`、`line-diff`、frontmatter/CSV 解析与脏 Tab 判定边界 |
| `tests/client-sidebar-file-ops.test.ts` | 路径规范化、重命名默认选区、粘贴来源仲裁、草稿路径迁移与隐藏文件状态纯逻辑 |
| `tests/client-path-bar-edit.test.ts` | 顶部路径栏聚焦/失焦值复位、标签路径读取优先级与提交状态机边界 |
| `tests/package-pack.test.ts` | 最小发布防线：`npm pack --dry-run` 校验全量构建产物、资产与元数据进出包边界（产物测试） |
| `tests/pack-report.test.ts` | `npm pack --json` 多形态报告解析边界 |
| `tests/dependency-versions.test.ts` | `@deepseek-ai/dsh-*` 依赖锁定版本、`peerDependencies` 下界与 `minimumReleaseAgeExclude` 校验 |
| `tests/dist-freshness.test.ts` | 基于单一事实源派生全量构建产物的缺失与过期边界判定 |
| `tests/helpers.ts` | 最小可编程后端 `ctx` 测试辅助 |

测试硬约束与反模式禁令见[宪章](../.specify/constitution.md)原则 II。文案与元数据的规范见 [i18n.md](./i18n.md)。

测试分层：

- `pnpm test:code`：纯 Node 环境下的插件函数输入输出与边界单元测试，以及 `@deepseek-ai/dsh-*` 依赖版本锁定校验。
- `pnpm test:dist`：由 `build` 末尾执行，校验 `npm pack` 进出包清单与全量产物新鲜度。
- 隔离实机端到端测试：验证宿主装载、全部前后端 HTTP 通信与真实浏览器中的前端交互，使用同版本独立 `@deepseek-ai/dsh`、独立 `DSH_HOME`、独立 profile 与独立非仓库 workspace。

纯文档流程变更不新增测试文件时，仍须运行质量门禁。专项验收步骤记录在对应 spec 的 `quickstart.md`。

## 实机验证

按 spec 的 `quickstart.md` 与 [real-device-test](../.dsh/skills/real-device-test/SKILL.md) 执行隔离实机验证。

## Spec Kit 流程

DSH 从 `.dsh/skills/` 加载 `speckit-*` skill，在对话框输入 `/` 调用。

- 执行条件见 [AGENTS.md](../AGENTS.md#开发流程) 的开发流程节。
- 分支与 worktree 规则见 `/speckit-worktree-create`。

| 步骤 | 命令 | 产出 |
| --- | --- | --- |
| 1 | `/speckit-worktree-create <需求描述>` | 主工作区 `main` 同步到 `origin/main`，占号分支与 worktree |
| 2 | `/speckit-specify <需求描述>` | 按当前分支定位 feature 目录，生成规格草稿与待确认决策 |
| 3 | `/speckit-clarify` | 探索结果、分批访谈记录、更新后的 spec，以及完整规格的 `Approved` 或 `Waived` 审查记录 |
| 4 | `/speckit-plan` | `plan.md` 与设计产物、实现细节访谈记录，以及完整计划的 `Approved` 或 `Waived` 审查记录 |
| 5 | `/speckit-tasks` | 通过规格与计划门禁后生成或增量更新的 `tasks.md` |
| 6 | `/speckit-analyze` | 跨产物一致性报告 |
| 7 | `/speckit-implement` | 复核门禁、按 `issues.md` 过滤并按实施阶段提交的实现；新未决项返回对应访谈 |
| — | `/speckit-intake <报告>` | `issues.md` 中的 issue 记录、判定与去向；流程途中收到任意来源的报告（含子代理汇报与自行发现）时先执行这一步 |
| 8 | `/speckit-worktree-finish` | 基线同步、编号校验、PR、无上限等待 CI 与合并、合并后同步主工作区 `main` 并清理，或以 `abandon` 放弃：删除 worktree 与本地分支，关闭 PR 并删除远程分支；两种模式都在清理前同步 `main` |

- `base_ref` 默认为 `origin/main`，必须已包含 `.specify/scripts/` 与 `.dsh/skills/`。
- 创建 worktree 时，`.specify/scripts/create-worktree.sh` 先同步远程全部分支，再推送 `<type>/<NNN>-<name>` 占号，最后创建 worktree。
- 同号分支按完整分支名排序，保留第一个，其余自动改号；占号失败时中止，不留下分支与 worktree。
- `/speckit-worktree-finish` 在推送与 PR 前运行 `.specify/scripts/check-spec-number.sh`，发现同号时停止。
- `worktrees/` 已加入 `.gitignore`，biome 与 vitest 也会跳过它。
- 记录与分流规则见 [speckit-intake](../.dsh/skills/speckit-intake/SKILL.md)，触发条件见 [AGENTS.md](../AGENTS.md#主流程)。

## 维护 Spec Kit 流程

`.dsh/skills/speckit-*` 由本仓库维护，直接修改对应的 `SKILL.md`。skill 不再从上游刷新，也不需要同步哈希或渲染源。

各技能的职责：

- [speckit-clarify](../.dsh/skills/speckit-clarify/SKILL.md)：需求探索、分批需求访谈与完整规格审查。
- [speckit-plan](../.dsh/skills/speckit-plan/SKILL.md)：技术探索、分批实现细节访谈与完整计划审查。
- [speckit-tasks](../.dsh/skills/speckit-tasks/SKILL.md)：任务生成前的规格与计划门禁。
- [speckit-implement](../.dsh/skills/speckit-implement/SKILL.md)：实现前复核与新未决项处理。
- [speckit-intake](../.dsh/skills/speckit-intake/SKILL.md)：issue 记录、判定与分流。

## 维护 worktree 脚本

worktree 脚本在 `.specify/scripts/`，配置在 `.specify/worktree-config.yml`。

- `spec-number-lib.sh`：编号解析与同号分支匹配。
- `check-spec-number.sh`：交付前的编号唯一性校验。
- `create-worktree.sh`：同步主工作区、占号并创建 worktree。
- `sync-main.sh`：主工作区 `main` 同步。
- `sync-baseline.sh`：把 `origin/main` 合入当前分支。
- `finish-worktree.sh`：清理 worktree 与分支。

## 文件地图

```text
cordis.patch.yml            # 根行、功能行与简洁模式预设
assets/
├── launcher.cjs            # 重启用的 detached 启动器
└── mobile.css              # 手机样式表
icon.svg                    # 插件图标
locale/                     # 插件元数据资源，规范见 i18n.md
rows/<子路径>/              # 功能行的元数据与图标，规范见 i18n.md
src/
├── index.ts                # 根行：聚合状态路由
├── compaction-config.ts    # 上下文压缩参数校验、宿主压缩模块加载、configEditor 热重载与路由
├── rows.ts                 # 行 id 与路由常量
├── row-status.ts           # 读 loader 汇总行状态
├── types.ts                # 宿主类型再导出
├── utils.ts                # JSON 响应与对象收窄
├── sweeper/index.ts        # 清理会话路由
├── reasoning-reset/index.ts# 清理推理块
├── claude-skills/
│   ├── index.ts            # 注册技能 provider
│   └── provider.ts         # 技能目录扫描与监听
├── restart/index.ts        # 重启路由
├── mobile/index.ts         # 手机样式表路由
├── perf-optimization/      # 性能优化行入口
├── sidebar-file-tools/     # 侧栏文件读写与文件操作路由
├── official-features/      # 官方宿主功能声明表、状态、profile 补丁辅助与路由
├── agent-optimization.ts   # Agent优化行入口桶
├── agent-optimization/     # 合并行配置 schema、规范化、能力装配与探针路由
├── tool-change-coordinator.ts # 共享 tools/change 合批与自写入屏蔽
├── slim-tool-schema/       # 原生工具 Schema 作用域影子裁剪
├── job-background-wait/    # 后台任务提示词替换与 job_output 影子
├── bash-instead-of-pwsh/   # 本机 Git Bash 探针、执行器、沙箱模式门禁与报错提示装饰
├── change-workdir/         # change_workdir 工具、工作区路径校验与 bash/pwsh workdir 移除
├── codex-behavior/         # 简洁模式五段通用行为约束提示词
├── lite-preset.ts          # 简洁模式预设入口桶
├── lite-preset/            # 简洁模式预设注册逻辑
├── lite-send-message/      # 简洁模式 send_message 子行
└── client/
    ├── index.ts            # 前端入口
    ├── chunk-loader.ts     # 按需分包加载器
    ├── locales.ts          # 中英文字典
    ├── status.ts           # 状态轮询与界面装卸
    ├── sweeper.tsx         # 扫帚按钮与面板
    ├── restart.tsx         # 重启按钮、对话框与遮罩
    ├── official-config-panel.tsx # 官方插件配置面板容器
    ├── official-features.tsx # 官方功能开关配置面板
    ├── compaction-config.tsx # 配置压缩参数面板
    ├── agent-optimization.tsx # Agent优化行配置面板
    ├── mobile.ts           # 手机样式表挂载
    ├── perf-optimization.ts # 终端标签页保持与性能样式注入
    └── sidebar-file-tools/ # 侧栏文件编辑、目录浏览、草稿、引用与悬停提及前端分包
dist/                       # 构建产物
scripts/release-archive.mjs # 发布时归档 CHANGELOG
tests/                      # vitest 测试
changelogs/                 # 各版本的 CHANGELOG 归档
docs/                       # 开发者文档
specs/<NNN>-<name>/         # 每个需求的 spec、plan、tasks 与 issues.md
.dsh/skills/                # Spec Kit 流程、实机测试与发布 skill
.specify/
├── constitution.md         # 项目宪章
├── worktree-config.yml     # worktree 配置
├── templates/              # Spec Kit 产物模板与审查区块
└── scripts/                # worktree 脚本
.github/workflows/ci.yml    # CI：check（Node 24）与 publish
```
