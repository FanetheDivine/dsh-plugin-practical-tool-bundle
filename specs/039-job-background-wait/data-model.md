# Data Model: 统一后台任务等待规范

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

本功能没有持久化数据；下列结构描述装配时的输入、输出与状态。

## 行声明

| 字段 | 值 | 说明 |
| --- | --- | --- |
| `id` | `job-background-wait` | 与 `cordis.patch.yml` 的行 id、模块子路径一致 |
| 模块名 | `dsh-plugin-practical-tool-bundle/job-background-wait` | 宿主按 `name` import |
| 默认状态 | 启用 | insert 且无 `disabled` |
| 配置 | 无 | 行为固定，不暴露选项 |
| 依赖服务 | `systemPrompt` | 只声明依赖，不调用其方法 |

## 装配输入

一次 `assemble()` 的上下文，只列本行读取的字段。

| 字段 | 类型 | 来源 | 用途 |
| --- | --- | --- | --- |
| `scope` | 作用域键，可缺省 | 宿主会话作用域 | 传入 `toolSet.view()` |
| `toolSet` | 已采纳工具集，可缺省 | 宿主 Agent 循环 | 判定 job 工具是否可见 |
| `signal` | 中止信号，可缺省 | 当前回合 | 本行不读取 |

`toolSet.view(scope)` 返回 `Map<工具名, 定义>`，已应用工具限制；判据是命中 `job_output`、`job_list`、`job_kill` 之一。

## 装配输出

| 字段 | 类型 | 本行动作 |
| --- | --- | --- |
| `sections` | `{ name, text, interpolate? }[]` | 命中 `tool:jobs` 时替换其 `text` |
| `contexts` | 动态上下文数组 | 不改 |
| `variables` | 变量表 | 不改 |

## 规则段

| 字段 | 值 |
| --- | --- |
| `name` | `tool:jobs`（沿用宿主段名） |
| `text` | [research.md](./research.md#r7-规则文本) 的英文草案 |
| 位置 | 沿用宿主原位置，段落顺序不变 |
| 约束 | 不含 `{{` 插值占位，纯 ASCII 标点 |

## 状态与转换

| 条件 | 结果 |
| --- | --- |
| 本行启用，`toolSet` 可见任一 job 工具，段存在 | 段落文本替换为规则，段落计数保持 1 |
| 本行启用，`toolSet` 可见任一 job 工具，段不存在 | 装配保持原样（没有可替换的段） |
| 本行启用，`toolSet` 不可见任何 job 工具 | 装配保持原样 |
| 本行启用，装配缺 `toolSet` | 装配保持原样 |
| 预设声明 `complete` 提示词 | 宿主在瀑布后恢复该段，本行修改被丢弃 |
| 本行停用或本包卸载 | 监听随 fiber 释放，装配回到宿主原文 |

## 校验规则

- 替换幂等：同一装配多次经过本行，结果一致。
- 段落唯一：装配结果中 `tool:jobs` 至多一段。
- 只读契约：本行不注册工具、不写 `contexts`、不改 `variables`。