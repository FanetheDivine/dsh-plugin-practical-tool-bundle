# Data Model & Contracts: 迁移插件模板测试体系、隔离实机脚本、轮询脚本与宪章 v3.0.0

## 1. 测试分层模型

| 层级 | 执行入口 | 运行环境 | 覆盖范围 | 明确边界 |
| --- | --- | --- | --- | --- |
| 函数边界单元测试 | `pnpm test:code` | 纯 Node（Vitest `code` project） | 插件后端纯逻辑与最小接线、前端纯状态/解析/计算函数、`tests/support/`、`dependency-versions` | 零假 DOM、零 `renderToStaticMarkup`、零 `makeClientCtx`、零 shell 脚本测试、零静态文案/CSS 字面值/README/提示词原文断言、零宿主机探测与真实短延时 |
| 最小发布防线 | `pnpm test:dist`（`pnpm build` 末尾执行） | 纯 Node（Vitest `dist` project） | `package-pack.test.ts` + `assertFreshDist`（从 `HOST_ENTRIES`、`CLIENT_BUNDLE_FILES` 与 `package.json` `exports` 派生） | 校验全量构建产物新鲜度与 `npm pack --dry-run` 进出包边界，不做 `dist/client*.js` 源码字符串断言 |
| 四重隔离实机测试 | `.dsh/skills/real-device-test/` | 同版本独立 `@deepseek-ai/dsh` + Playwright Chrome | 宿主装载、9 功能行激活、状态与功能路由、探针压测、侧栏按钮、手机样式、悬停 `@`、右键菜单、配置面板保存、控制台/页面 0 error | 全程隔离 `~/.dsh` 与插件仓库/worktree |

## 2. 构建产物单一事实源契约

| Field | Type | Constraints |
| --- | --- | --- |
| `HOST_ENTRIES` | `Record<string, string>` | 导出自 `tsdown.config.ts`；13 个键名映射 `dist/<name>.mjs`，值为 `src/*.ts` 映射 `dist/<rel>.d.ts` |
| `CLIENT_BUNDLE_FILES` | `readonly string[]` | 导出自 `tsdown.config.ts`；包含 `'client.js'` 与 `CLIENT_CHUNKS` 全部 `fileName`，映射 `dist/<fileName>` |
| `PackageExportsDistTargets` | `string[]` | 由 `exportDistTargets(pkg.exports)` 递归提取；全部非通配 `dist/` 路径（含 `.mjs`、`.js`、`.d.ts`）必须与真实产物严格一致 |
| `PackageForbiddenPrefixes` | `readonly string[]` | `['src/', 'tests/', 'scripts/', 'specs/', '.specify/', '.dsh/']`，tarball 内禁止出现 |

## 3. 轮询脚本输出与退出契约（宪章原则 VII）

| Field | Type | Constraints |
| --- | --- | --- |
| `PollingScriptConfig.interval` | integer (seconds) | `>= 1`；`wait-pr-checks.sh` 与 `wait-ci-run.sh` 默认 `15`；`wait-pr-merge.sh` 前 300s 为 `10`，之后为 `30` |
| `PollingScriptConfig.maxErrors` | integer | `>= 1`，默认 `5`；连续 `gh` 查询或解析失败达上限输出错误并退出 `1`，成功查询归零 |
| `PollingScriptConfig.ghBin` | string | 环境变量 `WORKTREE_GH` 指定，默认 `gh` |
| `PollingScriptConfig.signature` | string | 每轮排序构造状态签名；未变化输出 `0` 行，变化时输出 `1` 行 |

## 4. 实机测试四重隔离目录拓扑

| Entity / Path | Location | Invariants |
| --- | --- | --- |
| `IsolatedHostCache.root` | `${RDT_HOST_CACHE:-<tmpdir>/dsh-rdt-host}/dsh-<lockedVersion>` | 禁止与 `~/.dsh`、当前仓库或主仓库重叠；版本严格等于 `package.json` 全部 `@deepseek-ai/dsh-*` 锁定版本（`0.3.0-rc.2`） |
| `IsolatedRun.dshHome` | `${RDT_RUN_ROOT:-<tmpdir>/dsh-rdt-runs/<profile>}/dsh-home` | 禁止与 `~/.dsh`、当前仓库或主仓库重叠 |
| `IsolatedRun.workspace` | `${RDT_RUN_ROOT}/test-workspace` | 禁止与当前仓库或主仓库重叠；预置 `README.md`、`src/sample.ts` 与 `notes/hello.txt` 并注册到隔离 `workspace.json` |
| `IsolatedRun.guiPid` | `<dshHome>/profiles/<profile>/gui.pid` | 纯正整数真实 OS PID（Node `spawn(..., { detached: true })` 直接启动隔离 `dsh` 入口写入）；由 `gui-down.sh` 精确停止进程树并删除 |

## 5. 文档单一归属映射（宪章原则 III）

| 主题 | 唯一归属文档 | 其他文档引用方式 |
| --- | --- | --- |
| 宿主依赖版本、测试原则、质量门禁、脚本输出克制与 Spec 阶段门禁表 | `.specify/constitution.md` | 技能与 `docs/` 仅放链接引用 |
| 命令清单、测试分层与文件清单、worktree 与轮询脚本清单、文件地图 | `docs/development.md` | `AGENTS.md` 索引链接 |
| 四重隔离约束、实机执行步骤与环境变量 | `.dsh/skills/real-device-test/SKILL.md` | `docs/development.md`、`docs/known-risks.md` 链接引用 |
| 国际化与元数据规范 | `docs/i18n.md` | `docs/development.md` 链接引用 |
| 宿主版本与各功能行已知风险 | `docs/known-risks.md` | `AGENTS.md` 索引链接 |
