# 实机测试报告 2.0.10 (chore/047-upgrade-dsh-deps)

## 环境

- 宿主版本：`@deepseek-ai/dsh@0.3.0-rc.2`（隔离安装，profile `rdt-047`，mock provider）
- 浏览器：本机 Chrome（Playwright 无头模式）
- Node.js：`v24.22.2`（宿主 `engines.node` 为 `^24.22.3 || >=26.13.1`，安装时仅有引擎警告）

## A 装载

| 用例 | 结果 | 关键断言 |
| --- | --- | --- |
| A1 装载 | PASS | 根行与八行在 loader 中启用：`dsh-plugin-practical-tool-bundle`、`session-sweeper`、`reasoning-reset`、`claude-skills`、`restart-button`、`mobile-touch-ui`、`official-features`、`compaction-config`、`slim-tool-schema`；`fiber.state` 均为 `2` |
| A2 产物一致 | PASS | 已安装版本 `2.0.10`，`dist/index.mjs` 哈希 `f01806ccd9df` 与仓库一致 |
| A3 已删除行 | PASS | loader 共 247 个条目，不含 `lark-super-agent`、`sa-dispatch`、`sa-worker` |
| A3 状态路由 | PASS | `GET /api/dsh-practical-tools/status` 返回 200，全部 8 个行键均为布尔值且为 `true` |

## B 后端路由

| 用例 | 结果 | 关键断言 |
| --- | --- | --- |
| B1 清理会话拒绝空体 | PASS | `POST /sweep` 空体 `{}` 返回 HTTP 400，`ok: false` |
| B2 清理会话计数 | PASS | `POST /sweep` `{ ids: [], keepIds: [] }` 返回 HTTP 200，`ok: true`，五个计数为数字 |
| B3 重启 info | PASS | `GET /restart/info` 返回 HTTP 200，`pid: 7212`、`startedAt` 为数字，`runtime: "web"` |
| B4 手机样式表 | PASS | `GET /mobile.css` 返回 HTTP 200、`text/css`、10876 字节，含 `328px` 与 `max-width: 767px` |
| B5 已删除调度路由 | PASS | `GET /lark-super-agent/status` 返回 HTTP 404 |
| B6 官方功能 | PASS | `GET /official-features` 返回 HTTP 200，`ok: true`、`writable: true`、6 项功能明细 |
| B7 压缩参数配置 | PASS | `GET /compaction-config` 返回 HTTP 200，`ok: true`、`available: true`、`thresholdRatio: 0.4`、`retainRatio: 0.05` |

## C 前端

| 用例 | 结果 | 关键断言 |
| --- | --- | --- |
| C1 侧栏按钮 | PASS | 存在 `button[aria-label="清理会话"]` 与 `button[aria-label="重启 DSH"]` |
| C2 悬停一致 | PASS | 静止透明，悬停底色 alpha 均为 `0.12` |
| C3 手机放大 | PASS | 390×844 视口下 `data-dsh-mobile-css="link"`，含 `328px` 与 `44px` 规则，两按钮最小尺寸均不小于 44px |
| C4 控制台 | PASS | 全程 `console.error` 0 条、`pageerror` 0 条 |

截图：`shots/c1-sidebar.png`、`shots/c2-hover.png`、`shots/c3-mobile.png`（位于临时 profile，测试后随 profile 清理）。

## D 宿主漂移

| 漂移点 | 结果 | 依据 |
| --- | --- | --- |
| loader 行 id 前缀 | PASS | 全部行条目 id 为 `include:<行 id>`，A1 通过 |
| `FiberState` 序号 | PASS | 根行与八行 `fiber.state === 2`，A1 通过 |
| `dsh-session-store` 拆分 | PASS | 宿主 `@deepseek-ai/dsh-session-store@0.3.0-rc.2` 导出 `appendPluginRecord`，`reasoning-reset` 已激活 |
| `tool-registry-ptc` 命名 | PASS | 宿主包含 `@deepseek-ai/dsh-tool-registry-ptc@0.3.0-rc.2`，`slim-tool-schema` 状态为 `true` |
| React 运行时 | PASS | 侧栏与前端脚本正常挂载，C4 控制台零报错 |

## 热更新验证

| 项目 | 结果 | 依据 |
| --- | --- | --- |
| 客户端文案热更新与恢复 | PASS | 临时将 `src/client/locales.ts` 的 `action.label` 改为 `清理会话-hmr` 并运行 `pnpm build`，GUI 进程 PID `7212` 不变，页面无需刷新即出现 `aria-label="清理会话-hmr"` 且控制台零报错；还原文案重建后恢复为 `清理会话`，PID 仍为 `7212`。临时文案下 `test:dist` 的文案断言使构建命令退出 1，产物已先生成并触发替换；还原后 `pnpm build` 退出码为 0 |

## 发现的问题

- 实机测试驱动原先只校验 6 个功能行，未覆盖 `compaction-config` 与 `slim-tool-schema`，也缺少官方功能与压缩参数配置路由用例。已同步更新 `run-test.mjs`、`browser-test.mjs` 及相关技能文档，重新执行后全部通过。
- 测试机 Node.js `v24.22.2` 低于 `@deepseek-ai/dsh@0.3.0-rc.2` 声明的 `^24.22.3 || >=26.13.1`，本次实机用例通过；目标环境仍应按宿主声明使用合规 Node.js 版本。
- 未发现插件缺陷。

## 产物

- `results.json`、`browser-results.json`、`shots/` 位于临时 profile，测试后已随 profile 清理。
