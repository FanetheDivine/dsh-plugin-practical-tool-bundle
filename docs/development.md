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
| 宿主 | `src/index.ts`、`src/lite-preset.ts`、`src/agent-optimization.ts`、`src/experience-optimization.ts`、`src/widgets.ts`、`src/official-features/index.ts`、`src/codex-behavior/index.ts`、`src/lite-send-message/index.ts` | `dist/<name>.mjs` |
| 浏览器入口与按需分包 | `src/client/index.ts` 与 `tsdown.config.ts` 的 `CLIENT_CHUNKS` | `dist/client.js`、`dist/client.*.js`（共 24 个按需分包） |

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
| `pnpm run release` | 格式化、运行 `full-check` 并发布新版本 |

日常本地快速验证用 `pnpm check`；交付与合并门禁见[宪章](../.specify/constitution.md)原则 IV。`test:code` 与 `test:dist` 用于局部验证。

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
| `tests/row-status.test.ts` | 行状态判定：启用、禁用、fiber 未 ACTIVE、loader 缺失 |
| `tests/status-route.test.ts` | 状态路由的注册与响应形状 |
| `tests/sweeper.test.ts` | `deleteSession` 直接删除、活动会话跳过、非法 id、`keepIds`、后代去重与错误分类 |
| `tests/restart.test.ts` | 重启计划、端口推导、重复请求、响应形状 |
| `tests/reasoning-reset.test.ts` | 失败分类、去推理块、投影、每步一次 |
| `tests/claude-skills.test.ts` | 项目根查找、frontmatter、技能过滤、provider 注册 |
| `tests/official-features-*.test.ts` | 官方宿主功能状态、profile 补丁覆写、条件行保护与路由 |
| `tests/compaction-config.test.ts` | 压缩参数校验、快照读取、configEditor 热重载与路由 |
| `tests/slim-tool-schema.test.ts` | 工具 Schema 参数裁剪、原描述保留、PTC 跳过与热卸载恢复 |
| `tests/change-workdir.test.ts` | `change_workdir` 路径解析、工作区边界校验、`bash`/`pwsh` `workdir` 移除与三能力协调 |
| `tests/agent-optimization.test.ts` | Agent 优化合并行配置默认值与 volatile 解包、能力装配、事件合批、配置热切换与生命周期 |
| `tests/experience-optimization.test.ts` | 体验优化合并行五开关配置规范化、volatile 解包、子插件热切换与整行释放 |
| `tests/widgets.test.ts` | 小工具合并行双按钮开关配置规范化、volatile 解包、路由子插件热切换与整行释放 |
| `tests/tool-change-coordinator.test.ts` | `tools/change` 微任务合批、自写入屏蔽、异常恢复、根行监听绑定、Cordis 代理身份与探针计数 |
| `tests/agent-optimization-probe.test.ts` | 探针 GET 快照、环境门控、参数校验、并发冲突、重置与压力批次 |
| `tests/client-agent-optimization.test.ts` | Agent 优化配置面板草稿构造与差异写入 |
| `tests/client-experience-optimization.test.ts` | 体验优化配置面板五开关草稿构造与差异写入 |
| `tests/client-widgets.test.ts` | 小工具配置面板双开关草稿构造与差异写入 |
| `tests/codex-behavior.test.ts` | 简洁模式五段通用行为约束提示词的段名、段序、非空预算与卸载释放 |
| `tests/lite-preset.test.ts` | 简洁模式预设声明、原样注册、`readLimit: 300` 与已裁模块 |
| `tests/bash-instead-of-pwsh.test.ts` | 本机 Git Bash 执行器（含 UTF-8 注入）、沙箱模式分流、动态切换、描述与报错排查提示 |
| `tests/git-bash-utf8.test.ts` | Windows Git Bash `LANG=C.UTF-8` 环境变量补全、大小写无关保留与 `spawnTerminal` 桥接包装/还原 |
| `tests/bash-instead-of-pwsh-probe.test.ts` | 本机 Git Bash 探针：配置/环境变量/注册表/PATH/常见目录发现、WSL 与 rubash 排除及版本校验 |
| `tests/client-official-features.test.ts` | 官方插件配置面板两区块顺序、字典、DSH 原生控件与已禁用行汇总 |
| `tests/client-compaction-config.test.ts` | 上下文压缩配置区块、字典与输入校验 |
| `tests/client-sweeper.test.ts` | 扫帚槽位、悬停样式、面板文案 |
| `tests/client-restart.test.ts` | 按钮槽位、确认流程、rail 样式 |
| `tests/client-perf-optimization.test.ts` | 性能优化终端标签页保留纯函数与边界测试 |
| `tests/client-status.test.ts` | 10 秒状态轮询、行状态变更通知与分包按需装卸、竞态取消 |
| `tests/client-chunk-loader.test.ts` | 客户端分包按需加载器并发去重、缓存与失败重试 |
| `tests/client-language-loader.test.ts` | 10 种语言分包按需映射、纯文本先行热注入与降级 |
| `tests/client-sidebar-hover-mention.test.ts` | 右侧文件树 `@` 提及拼写、宿主引用写入与点击隔离 |
| `tests/client-sidebar-text-quote.test.ts` | 选中文本引用：引用标签拼写、源码行列反查与越界钳制 |
| `tests/client-sidebar-line-navigation.test.ts` | 行号导航协调：行号规范化、边界钳制与 `navigation.revision` 状态机迁移 |
| `tests/client-sidebar-markdown-line-map.test.ts` | Markdown 源码行号到渲染块路径的零依赖映射、嵌套列表/表格/代码块解析与空行/越界回落 |
| `tests/client-sidebar-file-tools.test.ts` | 侧栏能力增强：大文件限制、409 冲突、字号配置读写与编辑器模型 |
| `tests/client-sidebar-file-ops.test.ts` | 文件树右键、行内编辑与子文件夹新 Tab 打开的逻辑与路径校验 |
| `tests/client-dir-search-and-shortcuts.test.ts` | 目录浏览外部应用打开目录解析、搜索规则与偏好持久化、搜索结果树构造及 `Ctrl/Cmd+F` 快捷键作用域纯逻辑 |
| `tests/client-terminal-shortcuts.test.ts` | 侧栏 Shell 卡片剪贴板快捷键、提示符边界与列宽映射、选区删除替换、多行上下换行及撤销重做纯逻辑边界 |
| `tests/client-path-bar-edit.test.ts` | 上方路径栏编辑：路径规范化、校验与跳转逻辑 |
| `tests/client-editor-comment.test.ts` | 编辑态注释切换逻辑 |
| `tests/client-editor-shortcut-host.test.ts` | 宿主快捷键注册表接管与降级逻辑 |
| `tests/client-selection-info.test.ts` | 编辑态选区信息：Unicode 码点计数、行列格式、边界钳制 |
| `tests/sidebar-file-tools-host.test.ts` | 侧栏能力增强后端读写、编码校验与 `spawnTerminal` UTF-8 桥接挂载/还原 |
| `tests/sidebar-file-ops-host.test.ts` | `/ops/*` 文件操作路由：目录浏览、重命名、删除、根目录保护与隔离临时目录边界 |
| `tests/package-pack.test.ts` | 最小发布防线：`npm pack --dry-run` 校验全量构建产物、`exports` 目标、元数据与进出包边界（产物测试） |
| `tests/pack-report.test.ts` | `npm pack --json` 多形态报告解析与非法输入边界 |
| `tests/dependency-versions.test.ts` | `dsh-*` 开发依赖精确版本一致、`peerDependencies` 下界与锁定版本一致并列入 `minimumReleaseAgeExclude` |
| `tests/dist-freshness.test.ts` | 基于单一事实源派生全量构建产物的缺失与过期边界判定 |
| `tests/helpers.ts` | 最小后端 `ctx` 桩 |
| `tests/support/dist-freshness.ts` | 从 `tsdown.config.ts` 与 `package.json` `exports` 动态派生全量构建产物清单 |
| `tests/support/pack-report.ts` | 归一化 npm 11/12 的 `npm pack --json` 输出 |
| `tests/support/primitives.ts` | 为前端纯逻辑测试提供最小环境类型与无副作用桩导出 |

测试原则与分层硬约束见[宪章](../.specify/constitution.md)原则 II。文案与元数据的规范见 [i18n.md](./i18n.md)。

测试分层：

- `pnpm test:code`：纯 Node 环境下的插件函数输入输出与边界单元测试，以及 `@deepseek-ai/dsh-*` 依赖版本锁定校验。
- `pnpm test:dist`：由 `build` 末尾执行，校验 `npm pack` 进出包清单、元数据与全量产物新鲜度。
- 四重隔离实机端到端测试：验证宿主装载、前后端 HTTP 通信、前端 UI 交互与控制台零报错，流程见 [real-device-test](../.dsh/skills/real-device-test/SKILL.md)。

纯文档流程变更不新增测试文件时，仍须运行质量门禁。专项验收步骤记录在对应 spec 的 `quickstart.md`。

## 实机验证

按 spec 的 `quickstart.md` 验证。`real-device-test` skill 提供在真实宿主上安装、启用与清理 profile 的流程。

## Spec Kit 流程

DSH 从 `.dsh/skills/` 加载 `speckit-*` skill，在对话框输入 `/` 调用。

- 执行条件见 [AGENTS.md](../AGENTS.md#开发流程) 的开发流程节。
- 分支与 worktree 规则见 `/speckit-worktree-create`。

| 步骤 | 命令 | 产出 |
| --- | --- | --- |
| 1 | `/speckit-worktree-create <需求描述>` | 主工作区 `main` 同步到 `origin/main`，占号分支与 worktree |
| 2 | `/speckit-specify <需求描述>` | 探索现状写入 `research.md`，缓存外部文档/UI 到 `references/`，生成 `spec.md` 并按 `speckit-clarify` 规则澄清需求，完成后等待用户确认规格 |
| 3 | `/speckit-plan` | 补充技术调研到 `research.md`，按 `speckit-clarify` 规则澄清技术取舍，生成 `plan.md` 及 `data-model.md`、`contracts/`、`quickstart.md` 等设计产物，完成后等待用户确认方案 |
| 4 | `/speckit-tasks` | 按用户故事拆分的 `tasks.md`，含 `data-model.md` 受约束字段引用校验 |
| 5 | `/speckit-analyze` | 跨产物一致性报告，含 `data-model.md` 字段约束覆盖与冲突检查 |
| 6 | `/speckit-implement` | 按 `tasks.md` 阶段完成的实现与验收前汇总，完成后等待用户验收 |
| — | `/speckit-clarify` | 供 `speckit-specify` 与 `speckit-plan` 引用的通用提问规则 |
| — | `/speckit-intake <报告>` | `issues.md` 中的轻量记录，并按类型分流到 `/speckit-converge` 或 `/speckit-specify` |
| 7 | `/speckit-worktree-finish` | 基线同步、编号校验、PR、无上限等待 CI 与合并、合并后同步主工作区 `main` 并清理，或以 `abandon` 放弃：删除 worktree 与本地分支，关闭 PR 并删除远程分支；两种模式都在清理前同步 `main` |

- `base_ref` 默认为 `origin/main`，必须已包含 `.specify/scripts/` 与 `.dsh/skills/`。
- 创建 worktree 时，`.specify/scripts/create-worktree.sh` 先同步远程全部分支，再推送 `<type>/<NNN>-<name>` 占号，最后创建 worktree。
- 同号分支按完整分支名排序，保留第一个，其余自动改号；占号失败时中止，不留下分支与 worktree。
- `/speckit-worktree-finish` 在推送与 PR 前运行 `.specify/scripts/check-spec-number.sh`，发现同号时停止。
- `worktrees/` 已加入 `.gitignore`，biome 与 vitest 也会跳过它。
- 记录与分流规则见 [speckit-intake](../.dsh/skills/speckit-intake/SKILL.md)，触发条件见 [AGENTS.md](../AGENTS.md#主流程)。

## 维护 Spec Kit 流程

`.dsh/skills/speckit-*` 与 `.specify/templates/` 由本仓库直接维护，统一按当前 git 分支末段（匹配 `^[0-9]{3,}-`）推导 `specs/<NNN>-<name>/` 并直接读取 `.specify/templates/` 与 `.specify/constitution.md`。

- [speckit-clarify](../.dsh/skills/speckit-clarify/SKILL.md) 定义通用提问规则，由 [speckit-specify](../.dsh/skills/speckit-specify/SKILL.md) 与 [speckit-plan](../.dsh/skills/speckit-plan/SKILL.md) 引用。
- `research.md` 遵循 [research-template.md](../.specify/templates/research-template.md)，在 `speckit-specify` 阶段初始化并在 `speckit-plan` 阶段复用补充；`references/` 与外部来源索引遵循[宪章](../.specify/constitution.md)原则 V。
- [speckit-intake](../.dsh/skills/speckit-intake/SKILL.md) 独立维护 `issues.md` 与分流规则。
- [speckit-worktree-create](../.dsh/skills/speckit-worktree-create/SKILL.md) 与 [speckit-worktree-finish](../.dsh/skills/speckit-worktree-finish/SKILL.md) 管理分支占号、worktree 生命周期与 PR 交付。

## 维护 worktree 与轮询脚本

worktree 与 CI 轮询脚本在 `.specify/scripts/`，配置在 `.specify/worktree-config.yml`。输出规范见[宪章](../.specify/constitution.md)原则 VII。

- `spec-number-lib.sh`：编号解析与同号分支匹配。
- `check-spec-number.sh`：交付前的编号唯一性校验。
- `create-worktree.sh`：同步主工作区、占号并创建 worktree。
- `sync-main.sh`：主工作区 `main` 同步。
- `sync-baseline.sh`：把 `origin/main` 合入当前分支。
- `finish-worktree.sh`：清理 worktree 与分支。
- `wait-pr-checks.sh`：克制输出等待 PR CI 检查完成或快速失败。
- `wait-pr-merge.sh`：克制输出等待 PR 合并、关闭、冲突或评审反馈。

## 文件地图

```text
cordis.patch.yml            # 根行、功能行与简洁模式预设
assets/
└── launcher.cjs            # 重启用的 detached 启动器
icon.svg                    # 插件图标
locale/                     # 插件元数据资源，规范见 i18n.md
rows/<子路径>/              # 功能行的元数据与图标，规范见 i18n.md
src/
├── index.ts                # 根行：聚合状态路由
├── compaction-config.ts    # 上下文压缩参数校验、宿主压缩模块加载、configEditor 热重载与路由
├── rows.ts                 # 行 id 与路由常量
├── git-bash-utf8.ts        # Windows Git Bash UTF-8 环境变量补全与终端 spawnTerminal 桥接
├── row-status.ts           # 读 loader 汇总行状态
├── types.ts                # 宿主类型再导出
├── utils.ts                # JSON 响应与对象收窄
├── sweeper/index.ts        # 清理会话路由
├── reasoning-reset/index.ts# 清理推理块
├── claude-skills/
│   ├── index.ts            # 注册技能 provider
│   └── provider.ts         # 技能目录扫描与监听
├── restart/index.ts        # 重启路由子模块
├── experience-optimization.ts       # 体验优化行入口桶
├── experience-optimization/         # 体验优化五开关配置 schema 与子插件热装卸
├── widgets.ts                       # 小工具行入口桶
├── widgets/                         # 小工具双开关配置 schema 与子插件热装卸
├── official-features/      # 官方宿主功能声明表、状态、profile 补丁辅助与路由
├── agent-optimization.ts          # Agent优化行入口桶
├── agent-optimization/            # 合并行配置 schema、规范化、能力装配与探针路由
├── tool-change-coordinator.ts # 共享 tools/change 合批与自写入屏蔽
├── slim-tool-schema/       # 原生工具 Schema 作用域影子裁剪
├── job-background-wait/    # 后台任务提示词替换与 job_output 影子
├── bash-instead-of-pwsh/   # 本机 Git Bash 探针、执行器、沙箱模式门禁与报错提示装饰
├── change-workdir/         # change_workdir 工具、工作区路径校验与 bash/pwsh workdir 移除
├── codex-behavior/         # 简洁模式五段通用行为约束提示词
├── lite-send-message/      # 简洁模式 send_message 子行
└── client/
    ├── index.ts            # 前端入口
    ├── locales.ts          # 中英文字典
    ├── status.ts           # 状态轮询与界面装卸
    ├── sweeper.tsx         # 扫帚按钮与面板
    ├── restart.tsx         # 重启按钮、对话框与遮罩
    ├── perf-optimization.ts# 禁止过渡动画与终端标签页保持连接挂载器
    ├── official-features.tsx # 官方功能开关配置面板
    ├── compaction-config.tsx # 配置压缩参数面板
    ├── agent-optimization.tsx       # Agent 优化行配置面板
    ├── experience-optimization.tsx  # 体验优化行配置面板
    └── widgets.tsx                  # 小工具行配置面板
dist/                       # 构建产物
scripts/release-archive.mjs # 发布时归档 CHANGELOG
tests/                      # vitest 测试
changelogs/                 # 各版本的 CHANGELOG 归档
docs/                       # 开发者文档
specs/<NNN>-<name>/         # 每个需求的 spec、plan、tasks 与 issues.md
.dsh/skills/
├── real-device-test/       # 四重隔离实机端到端测试 skill 与脚本
├── release/                # 发版 skill
└── speckit-*/              # Spec Kit 流程 skill
.specify/
├── constitution.md         # 项目宪章
├── worktree-config.yml     # worktree 配置
├── templates/              # Spec Kit 产物模板
└── scripts/                # worktree 与 CI 轮询脚本
.github/workflows/ci.yml    # CI：check（Node 24）与 publish
```
