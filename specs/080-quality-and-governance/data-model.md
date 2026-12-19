# Phase 1 Data Model: 测试分层、隔离拓扑与治理实体

**Feature**: `test/080-quality-and-governance` | **Date**: 2026-12-19

## 1. 测试分层模型

| 层级 | 执行入口 | 目标对象 | 允许依赖 | 明确禁止 |
| --- | --- | --- | --- | --- |
| 函数单元测试 | `pnpm test:code` | 插件后端与前端纯逻辑函数 | 纯内存输入、显式依赖注入、隔离临时目录（`afterEach` 清理）、假时钟/显式异步栅栏 | README 检查、shell 脚本、文案/提示词/CSS 字符串复述、假 DOM、`renderToStaticMarkup`、假 HTTP 路由胶水、宿主机软件探测、真实短延时 |
| 最小发布防线 | `pnpm test:dist` + `dependency-versions.test.ts` | 发布包进出包清单、全量产物新鲜度、`@deepseek-ai/dsh-*` 依赖锁定 | `package.json`、`tsdown.config.ts`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`npm pack --dry-run --json` | `dist/client.js` 源码字符串匹配、手写 YAML 正则、硬编码局部产物列表 |
| 隔离 DSH 实机测试 | `.dsh/skills/real-device-test/` | 宿主装载、全部前后端 HTTP 通信、真实浏览器中的前端展示与交互 | 同版本独立 `@deepseek-ai/dsh`、隔离 `DSH_HOME`、独立 profile、独立非仓库 workspace、Playwright + Chrome | 读写用户 `~/.dsh`、复用或修改全局 `dsh`、把项目仓库/worktree 作为工作区 |

## 2. 隔离实机测试目录拓扑

```text
<RDT_HOST_CACHE>/                         # 默认 <os.tmpdir()>/dsh-rdt-host/
└── dsh-<locked-version>/                 # 与 package.json @deepseek-ai/dsh-* 精确同版本
    ├── .rdt-pinned
    └── node_modules/@deepseek-ai/dsh/

<RDT_RUN_ROOT>/                           # 默认 <os.tmpdir()>/dsh-rdt-runs/<profile>/
├── dsh-home/                             # 独立 DSH_HOME（绝不触碰 ~/.dsh）
│   └── profiles/<profile>/
│       ├── package.json                  # 链接安装当前插件仓库
│       ├── cordis.patch.yml              # mock provider + HMR 监听 <repo>/dist
│       ├── test-sessions/
│       ├── test-storage/workspace.json   # 指向下方独立 test-workspace
│       ├── test-credentials.yaml
│       ├── shots/
│       ├── gui.pid                       # 仅记录本次测试启动的 GUI 进程号
│       ├── gui-run.log
│       ├── results.json
│       └── browser-results.json
└── test-workspace/                       # 专用测试工作区（严禁为仓库或 worktree）
    ├── README.md                         # 样本 Markdown（供编辑/选区/文本引用测试）
    ├── hello.ts                          # 样本代码文件（供高亮/注释/编辑测试）
    ├── config.json                       # 样本 JSON
    └── nested/
        └── note.txt                      # 样本子目录文件（供目录浏览/重命名/删除/新建测试）
```

### 校验不变量

- `lockedVersion` 必须取自 `<repo>/package.json` 的 `devDependencies` 中全部 `@deepseek-ai/dsh-*` 包且版本唯一。
- `workspacePath` 规范化后 MUST NOT 等于 `<repo>`，MUST NOT 位于 `<repo>` 内部，也 MUST NOT 为 `<repo>` 的祖先目录。
- `DSH_HOME` 规范化后 MUST NOT 等于用户默认 `~/.dsh`。

## 3. 治理文档单一归属映射

| 规则/信息 | 唯一归属文档 | 其他文档引用方式 |
| --- | --- | --- |
| 测试硬约束与反模式禁令（原则 II）、交付门禁（原则 IV） | `.specify/constitution.md` | 仅放 Markdown 链接 |
| Spec 流程步骤与门禁执行指令 | `.dsh/skills/speckit-*/SKILL.md` & `.specify/templates/*` | 链接宪章条款 |
| 开发工作流总览与必做触发条件 | `AGENTS.md` | 链接宪章与 `docs/development.md` |
| 测试分层说明、命令清单与文件地图 | `docs/development.md` | 链接宪章与 `real-device-test` |
| 隔离实机测试操作与脚本用法 | `.dsh/skills/real-device-test/SKILL.md` | `docs/development.md` 仅链接 |
