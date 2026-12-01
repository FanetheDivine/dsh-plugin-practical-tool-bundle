# Data Model: 简洁模式在 Windows 使用 dsh-bash-native 的 bash

## EngineProbe

一次预设注册时的引擎判定结果。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ready` | boolean | 锁文件、大小、哈希与启动探针全部通过 |
| `enginePath` | string \| undefined | 打包引擎绝对路径；用于告警 |
| `reason` | string \| undefined | 失败原因，失败时必填 |

状态转换：

1. 定位依赖包根失败 → `ready: false`，`reason` 说明无法解析 `dsh-bash-native`。
2. 缺 `engine.lock.json` 或 `artifact` 字段不合法 → `ready: false`。
3. 缺引擎文件、大小不符、sha256 不符 → `ready: false`，`reason` 带期望值与实测值。
4. 引擎启动失败、超时、退出码非 0 或输出为空 → `ready: false`。
5. 全部通过 → `ready: true`。

## LitePresetConfig

`cordis.patch.yml` 中 `preset-lite` 行的配置，原样传给注册模块。

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | string | 必须为 `lite` |
| `name` | string | 非空 |
| `description` | string | 可选 |
| `order` | number | 可选 |
| `plugins` | unknown[] | 非空插件行列表；含 `!!js` 节点时由 Loader 保留 |

## CompositionRow

预设子行的最小结构。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 行标识，预设内唯一 |
| `name` | string | 模块说明符 |
| `group` | boolean | `true` 表示 `cordis:group` |
| `isolate` | object | 隔离的服务名 |
| `config` | object \| row[] | 插件配置或组子行 |
| `disabled` | boolean \| `{ __jsExpr }` | 停用条件；本包只在新增行写布尔值 |

## Composition States

| 平台 | 引擎状态 | `tool-bash` 行 | `tool-pwsh` 行 | shell 组 | 模型可见 shell |
| --- | --- | --- | --- | --- | --- |
| win32 | ready | 原行保持停用（平台表达式） | `disabled: true` | 存在，含执行器与 `tool-bash` | `bash` |
| win32 | not ready | 原行保持停用 | 原行保持启用（非 win32 停用） | 不存在 | `pwsh` |
| 非 win32 | 不探测 | 原行保持启用 | 原行保持停用 | 不存在 | 宿主 `bash` |

## Shell Group

Windows 且引擎就绪时插入的组。

| 字段 | 值 |
| --- | --- |
| `id` | `lite-bash-shell` |
| `name` | `cordis:group` |
| `group` | `true` |
| `isolate` | `{ shell: true }` |
| `config[0]` | `{ id: bash-native, name: dsh-plugin-practical-tool-bundle/lite-bash-executor, config: { confine: true, requireEngineOnLoad: false } }` |
| `config[1]` | `{ id: tool-bash, name: @deepseek-ai/dsh-tool-bash }` |

## Executor Bridge

`dsh-plugin-practical-tool-bundle/lite-bash-executor` 的默认导出是 dsh-bash-native 的执行器插件。它不增加配置字段；`confine` 与 `requireEngineOnLoad` 由预设行提供。

## Warning Record

| 字段 | 说明 |
| --- | --- |
| level | `warn` |
| 文本 | `lite: bash engine unavailable, keeping pwsh. <reason> (engine: <path>)` |
| 次数 | 每次预设注册最多一条 |