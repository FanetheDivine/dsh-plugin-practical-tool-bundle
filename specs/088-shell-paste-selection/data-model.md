# Data Model: 侧栏 Shell 卡片粘贴后清除内容选中态

## Paste Completion Plan Input

一次终端粘贴手势结束后用于计算后续动作的输入快照。

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `nativePasteSeen` | `boolean` | 必填 | 同轮宏任务内是否观测到浏览器原生 `paste` 事件 |
| `clipboardText` | `string \| null` | 必填；原生粘贴已发生时为 `null` | 剪贴板回退读取结果，`null` 表示未读取或读取失败 |
| `targetReady` | `boolean` | 必填 | `.xterm-helper-textarea` 仍连接且可写 |

## Paste Completion Step

粘贴完成后按顺序执行的最小动作。

| 取值 | 说明 |
| --- | --- |
| `paste-clipboard` | 向输入框派发携带剪贴板文本的合成 `paste` 事件 |
| `clear-selection-highlight` | 向输入框派发空 `paste` 事件，由 xterm 按当前括号粘贴模式决定是否发送空括号帧 |

## 计划推导规则

| 条件 | 结果步骤 |
| --- | --- |
| `targetReady === false` | 空列表 |
| `nativePasteSeen === true` | `['clear-selection-highlight']` |
| `nativePasteSeen === false` 且 `clipboardText === null` 或 `clipboardText === ''` | 空列表 |
| `nativePasteSeen === false` 且 `clipboardText` 非空 | `['paste-clipboard', 'clear-selection-highlight']` |

## 状态转换

1. 命中粘贴快捷键：聚焦输入框并停止 `keydown` 传播，注册一次性原生 `paste` 观测器与同轮宏任务定时器。
2. 原生 `paste` 到达：仅可信事件（`isTrusted === true`）置位 `nativePasteSeen`。
3. 同轮宏任务结束：清理观测器，读取剪贴板（仅在未观测到原生粘贴时），按上表生成并执行步骤。
4. 合成 `paste` 事件 `isTrusted === false`，不会再次置位 `nativePasteSeen`。
5. 空粘贴事件处理过程中 xterm 清空 `.xterm-helper-textarea` 残留值；未启用括号粘贴的终端不产生任何输入数据。
