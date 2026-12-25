# Data Model: 拓展「体验优化」中的 Turn Fork 能力

## Configuration & Status Entities

### 1. `ExperienceOptimizationConfig`（扩展）

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `sidebarFileTools` | `boolean` | `true` | 侧栏能力增强（已有） |
| `keepTerminalMounted` | `boolean` | `true` | Shell 保持连接（已有） |
| `disableTransitions` | `boolean` | `true` | 禁止过渡动画（已有） |
| `claudeSkills` | `boolean` | `true` | 加载项目 Claude 技能（已有） |
| `reasoningReset` | `boolean` | `true` | 推理报错自动重试（已有） |
| `extendTurnFork` | `boolean` | `true` | 新增：让已渲染但被禁用的 Turn 尾部 Fork 按钮均保持可用（`.volatile()`） |

- **校验规则**：非布尔值、`undefined` 或 `Volatile.get()` 抛错时回落为 `true`。
- **持久化**：经 `props.form.mutate` 以 `{ op: 'set', path: ['extendTurnFork'], value }` 写入宿主 profile。

### 2. `RowStatus`（扩展）

在原有 11 项状态键基础上新增 `extendTurnFork: boolean | null`（共 12 项）：

- `loader` 不可用时为 `null`（前端保持现状）。
- `experience-optimization` 行停用或 fiber 非 `ACTIVE` 时为 `false`。
- `experience-optimization` 激活时解析 `fiber.effectiveConfig.extendTurnFork ?? options.config.extendTurnFork`，缺省或非法值回落为 `true`。

## Client Runtime Entities

### 3. `TurnTailNodeLike`（包装输入/输出）

```ts
interface TurnTailNodeLike {
  readonly kind: 'turn-tail';
  readonly data: {
    readonly turn: number;
    readonly seq: number;
    readonly closing: {
      readonly finalNode: { readonly seq: number; readonly messageId?: string };
    } | null;
    readonly branchUnavailable: boolean;
  };
  readonly location?: {
    readonly kind: string;
    readonly turn?: {
      readonly turn: number;
      readonly end?: {
        readonly seq: number;
        readonly data?: { readonly reason?: { readonly kind?: string } };
      };
    };
  };
}
```

- **变换规则 (`patchTurnTailNode`)**：当 `node.data.branchUnavailable === true` 时返回浅拷贝 `{ ...node, data: { ...node.data, branchUnavailable: false } }`；否则原样返回引用。

### 4. `ChatSnapshot` 包装投影（`wrapChatSnapshotForTurnTail`）

- 仅覆盖 `snapshot.nodes.get(key)` 返回值：将非 `undefined` 节点的 `anchorSeq` 覆盖为 `Number.NEGATIVE_INFINITY`，其余属性（`kind`、`data.blocks` 等）及 `snapshot.timeline`、`snapshot.locations` 保持原样。
- 通过 `WeakMap<object, object>` 缓存 `snapshot -> wrappedSnapshot`，保证同一快照多次读取引用一致。

### 5. `TurnFork` 边界解析（`resolveInterruptedFallbackSeq`）

- **状态流转**：
  1. 当 `reasonKind !== 'interrupted'`：直接调用宿主 `forkAt(seq)`。
  2. 当 `reasonKind === 'interrupted'`：先以 `turnEndSeq` 调用 `uiWorkspace.forkSession(sessionId, undefined, { atSeq: turnEndSeq })`；成功则调用 `uiWorkspace.openSession(childId)`。
  3. 若上述请求拒绝（典型原因为冷读内存合成 `turn/end` 超出已落盘范围 `INVALID_BOUNDARY`），调用 `resolveInterruptedFallbackSeq(entries, turnEndSeq)` 从 `turnEndSeq` 向前跳过合成尾事件：
     - 匹配 `turn/end`（`seq === turnEndSeq` 且 `reason.kind === 'interrupted'`，记录 `closerTime = turnEnd.time` 与 `turn = turnEnd.data.turn`）；
     - 跳过紧邻的 `step/end`（同 `turn` 且 `time === closerTime`）；
     - 跳过连续的合成 `tool/result`（同 `turn`、`time === closerTime` 且 `data.message.id` 以 `interrupted-tool-result-` 开头）。
  4. 取前一个真实已落盘事件的 `seq` 再次调用 `uiWorkspace.forkSession(sessionId, undefined, { atSeq: fallbackSeq })`，成功则打开 `childId`。
