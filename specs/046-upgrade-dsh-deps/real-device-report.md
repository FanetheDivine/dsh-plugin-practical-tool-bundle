# 实机测试报告 2.0.9 (chore/046-upgrade-dsh-deps)

## 环境

- 宿主版本：`@deepseek-ai/dsh@0.3.0-rc.1`（隔离安装与独立 profile `rdt-046`）
- profile：`rdt-046`（Web 模式，mock provider）
- 浏览器：本机 Chrome（Playwright 无头模式）

## A 装载

| 用例 | 结果 | 关键断言 |
| --- | --- | --- |
| A1 装载与行状态 | PASS | `run-test.mjs` 根行与受检功能行均在 loader 中启用（`disabled: false`、`fiber.state: 2`），`RDT_DONE {"pass":3,"fail":0}` |
| A2 产物一致 | PASS | 已安装版本 `2.0.9`，`dist/index.mjs` 哈希 `f01806ccd9df` 与工作区一致 |
| A3 状态路由 | PASS | `GET /api/dsh-practical-tools/status` 返回 HTTP 200，`ok: true`，全部 8 项键（`sweeper`、`reasoningReset`、`claudeSkills`、`restart`、`mobile`、`officialFeatures`、`compactionConfig`、`slimToolSchema`）均为 `true`；参考脚本 `browser-test.mjs` 仅因历史硬编码 6 键断言未包含后两项 |

## B 后端路由

| 用例 | 结果 | 关键断言 |
| --- | --- | --- |
| B1 清理会话拒绝空体 | PASS | `POST /api/dsh-practical-tools/sweep` 空体 `{}` 返回 HTTP 400，`ok: false` |
| B2 清理会话计数 | PASS | `POST /api/dsh-practical-tools/sweep` `{ ids: [], keepIds: [] }` 返回 HTTP 200，`ok: true` |
| B3 重启 info | PASS | `GET /api/dsh-practical-tools/restart/info` 返回 HTTP 200，`pid: 27948`、`runtime: "web"` |
| B4 手机样式表 | PASS | `GET /api/dsh-practical-tools/mobile.css` 返回 HTTP 200、`text/css`、`10876` 字节，含 `328px` 与 `max-width: 767px` |
| B5 已删除调度路由 | PASS | `GET /api/dsh-practical-tools/lark-super-agent/status` 返回 HTTP 404 |
| B6 官方功能开关路由 | PASS | `GET /api/dsh-practical-tools/official-features` 返回 HTTP 200，`writable: true`，6 项官方功能明细与宿主行状态完整 |
| B7 压缩参数配置路由 | PASS | `GET /api/dsh-practical-tools/compaction-config` 返回 HTTP 200，`available: true`、`writable: true`、`thresholdRatio: 0.4`、`retainRatio: 0.05` |

## C 前端

| 用例 | 结果 | 关键断言 |
| --- | --- | --- |
| C1 侧栏按钮 | PASS | 存在 `button[aria-label="清理会话"]` 与 `button[aria-label="重启 DSH"]` |
| C2 悬停一致 | PASS | 悬停底色 alpha 均为 `0.12`，静止透明 |
| C3 手机放大 | PASS | 390×844 视口下 `data-dsh-mobile-css="link"`，规则含 `328px` 与 `44px`，两按钮最小尺寸 >= 44px |
| C4 控制台 | PASS | React 19 运行时下全程 `console.error` 0 条、`pageerror` 0 条 |

## D 宿主漂移

| 漂移点 | 结果 | 依据 |
| --- | --- | --- |
| React 19 运行时 | PASS | 宿主 `0.3.0-rc.1` 提供 React 19.3，侧栏与前端脚本正常挂载且控制台零报错 |
| `dsh-session-store` 拆分 | PASS | `reasoning-reset` 从 `@deepseek-ai/dsh-session-store` 导入 `appendPluginRecord`，`fiber.state === 2` |
| `tool-registry-ptc` 命名 | PASS | `slim-tool-schema` 激活且 status 路由为 `true` |

## 热更新验证

| 项目 | 结果 | 依据 |
| --- | --- | --- |
| 客户端文案热更新与恢复 | PASS | 修改 `src/client/locales.ts` 中 `action.label` 为 `清理会话-hmr` 并运行 `pnpm build`，GUI PID 保持 `27948` 不变且页面无需刷新即变为新 `aria-label`；还原文案重建后恢复为 `清理会话` 且控制台零报错 |

## 环境清理

- GUI 进程（端口 `3210` / PID `27948`）已终止。
- 临时隔离 profile `rdt-046` 已删除。
