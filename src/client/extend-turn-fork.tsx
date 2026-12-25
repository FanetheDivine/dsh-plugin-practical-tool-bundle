/**
 * 「体验优化」拓展 Turn Fork 前端分包：
 * 沿用 DSH 原有 Turn 尾部 Fork 位置，在保持子槽位、用量面板与原生样式的前提下，
 * 解除非正常结束与后续节点导致的禁用限制，并兼容冷读崩溃中断 Turn 的已落盘截断边界。
 */
import type { Context } from '@deepseek-ai/cordis';
import { type ComponentType, memo, useCallback, useMemo } from 'react';

/** 宿主对话节点槽位名。 */
export const CHAT_NODE_SLOT = 'conversation.chat.node';

/** Turn 尾部节点在 keyed 槽位中的键值。 */
const TURN_TAIL_KEY = 'turn-tail';

/** 用于触发槽位版本递增刷新已挂载视图的临时非碰撞键名。 */
const REFRESH_BUMP_KEY = '__dsh_practical_tools_extend_turn_fork_refresh__';

/** 合成中断工具结果消息 id 前缀（与 `@deepseek-ai/dsh-session` 一致）。 */
const INTERRUPTED_TOOL_RESULT_PREFIX = 'interrupted-tool-result-';

/** 日志前缀。 */
const LOG_PREFIX = '[dsh-plugin-practical-tool-bundle] extend-turn-fork:';

/** 空组件：仅用于临时注册刷新槽位版本号，不参与任何节点渲染。 */
const NOOP_COMPONENT = () => null;

/** TurnTailNode 最小数据结构。 */
export interface TurnTailNodeLike {
  readonly kind: string;
  readonly data: {
    readonly turn: number;
    readonly seq: number;
    readonly closing: {
      readonly finalNode: {
        readonly seq: number;
        readonly messageId?: string | undefined;
      };
    } | null;
    readonly branchUnavailable: boolean;
    readonly [key: string]: unknown;
  };
  readonly location?: {
    readonly kind?: string;
    readonly turn?: {
      readonly turn?: number;
      readonly end?: {
        readonly seq: number;
        readonly data?: {
          readonly reason?: { readonly kind?: string };
        };
      };
    };
  };
  readonly [key: string]: unknown;
}

/** ChatSnapshot 最小结构。 */
export interface ChatSnapshotLike {
  readonly nodes: {
    get(key: string): { readonly anchorSeq?: number; readonly [key: string]: unknown } | undefined;
    readonly [key: string]: unknown;
  };
  readonly [key: string]: unknown;
}

/** `useChat` 选择器 Hook 最小签名。 */
export type UseChatSelectorLike = <Selected>(
  selector: (snapshot: ChatSnapshotLike) => Selected,
  equal?: (left: Selected, right: Selected) => boolean,
) => Selected;

/** `eventSource` 条目最小结构。 */
export interface SessionEventEntryLike {
  readonly type: 'event' | 'transient';
  readonly event: {
    readonly type: string;
    readonly seq: number;
    readonly time: number;
    readonly data?: {
      readonly turn?: number;
      readonly reason?: { readonly kind?: string };
      readonly message?: { readonly id?: string };
      readonly [key: string]: unknown;
    };
  };
}

/** 宿主 `ctx.uiWorkspace` 最小接口。 */
export interface UiWorkspaceForkLike {
  forkSession(
    sessionId: string,
    onCreated?: (childId: string) => void,
    options?: { readonly atSeq?: number },
  ): Promise<string>;
  openSession(target: string): void;
}

/** 宿主 `ctx.sessions` 最小接口。 */
export interface SessionsBindingLike {
  binding(sessionId: string):
    | {
        readonly eventSource?: {
          getSnapshot(): { readonly entries: readonly SessionEventEntryLike[] };
        };
      }
    | undefined;
}

/** 宿主 `SlotCore` 最小接口。 */
export interface SlotsRegistryLike {
  entries(key: string): readonly SlotEntryLike[];
  subscribe(key: string, fn: () => void): () => void;
  register?(
    options: { readonly name: string; readonly key: string; readonly priority?: number },
    component: unknown,
  ): () => void;
}

/** 槽位条目最小结构。 */
export interface SlotEntryLike {
  component: unknown;
  readonly options?: {
    readonly key?: string;
    readonly priority?: number;
  };
}

/** 包装组件接收的宿主 props 最小结构。 */
interface TurnTailWrappedProps {
  readonly node: TurnTailNodeLike;
  readonly forkAt: (seq: number) => void;
  readonly useChat: UseChatSelectorLike;
  readonly sessionId?: string;
  readonly [key: string]: unknown;
}

const wrappedSnapshotCache = new WeakMap<object, ChatSnapshotLike>();

/** 输出一条告警日志。 */
function warnExtendFork(message: string): void {
  console.warn(`${LOG_PREFIX} ${message}`);
}

/**
 * 清除 `TurnTailNode.data.branchUnavailable` 标记，使其不再阻断原生分支按钮点击。
 * 当原本已为 `false` 时返回原引用，避免额外对象分配。
 */
export function patchTurnTailNode(node: TurnTailNodeLike): TurnTailNodeLike {
  if (!node.data.branchUnavailable) return node;
  return {
    ...node,
    data: {
      ...node.data,
      branchUnavailable: false,
    },
  };
}

/**
 * 包装 `ChatSnapshot`，仅将 `nodes.get()` 返回节点的 `anchorSeq` 置为 `-Infinity`，
 * 从而屏蔽 `TurnTailNodeView` 的 `hasLaterChatNode` 禁用判定，同时保留 `timeline` 与 `blocks` 以确保显隐时机不变。
 */
export function wrapChatSnapshotForTurnTail(snapshot: ChatSnapshotLike): ChatSnapshotLike {
  if (
    typeof snapshot !== 'object' ||
    snapshot === null ||
    typeof snapshot.nodes?.get !== 'function'
  ) {
    return snapshot;
  }
  const cached = wrappedSnapshotCache.get(snapshot);
  if (cached !== undefined) return cached;

  const originalNodes = snapshot.nodes;
  const wrappedNodes = Object.create(originalNodes, {
    get: {
      value: (key: string) => {
        const node = originalNodes.get(key);
        if (node === undefined) return undefined;
        return {
          ...node,
          anchorSeq: Number.NEGATIVE_INFINITY,
        };
      },
      configurable: true,
      enumerable: true,
    },
  }) as ChatSnapshotLike['nodes'];

  const wrapped = Object.create(snapshot, {
    nodes: {
      value: wrappedNodes,
      configurable: true,
      enumerable: true,
    },
  }) as ChatSnapshotLike;

  wrappedSnapshotCache.set(snapshot, wrapped);
  return wrapped;
}

/**
 * 为冷读崩溃中断（`interrupted`）且 `turn/end` 为内存合成事件的 Turn 解析最后一个真实已落盘事件序号。
 * 非 `interrupted` 或无法找到有效前序已落盘事件时返回 `undefined`。
 */
export function resolveInterruptedFallbackSeq(
  entries: readonly SessionEventEntryLike[],
  turnEndSeq: number,
): number | undefined {
  let endIndex = -1;
  for (let idx = entries.length - 1; idx >= 0; idx -= 1) {
    const item = entries[idx];
    if (item?.type === 'event' && item.event.seq === turnEndSeq) {
      endIndex = idx;
      break;
    }
  }
  if (endIndex < 0) return undefined;

  const turnEnd = entries[endIndex]?.event;
  if (turnEnd === undefined || turnEnd.type !== 'turn/end') return undefined;
  if (turnEnd.data?.reason?.kind !== 'interrupted') return undefined;

  const closerTime = turnEnd.time;
  const turn = turnEnd.data.turn;
  let index = endIndex - 1;

  while (index >= 0 && entries[index]?.type !== 'event') {
    index -= 1;
  }
  if (index >= 0) {
    const candidate = entries[index]?.event;
    if (
      candidate !== undefined &&
      candidate.type === 'step/end' &&
      candidate.time === closerTime &&
      candidate.data?.turn === turn
    ) {
      index -= 1;
    }
  }

  while (index >= 0) {
    const item = entries[index];
    if (item?.type !== 'event') {
      index -= 1;
      continue;
    }
    const candidate = item.event;
    const messageId = candidate.data?.message?.id;
    if (
      candidate.type === 'tool/result' &&
      candidate.time === closerTime &&
      candidate.data?.turn === turn &&
      typeof messageId === 'string' &&
      messageId.startsWith(INTERRUPTED_TOOL_RESULT_PREFIX)
    ) {
      index -= 1;
      continue;
    }
    break;
  }

  while (index >= 0) {
    const item = entries[index];
    if (
      item?.type === 'event' &&
      typeof item.event.seq === 'number' &&
      item.event.seq < turnEndSeq
    ) {
      return item.event.seq;
    }
    index -= 1;
  }
  return undefined;
}

/**
 * 执行 Turn 尾部 Fork：普通状态直接沿用宿主 `forkAt`；
 * `interrupted` 优先尝试 `turn/end.seq`，在冷读未落盘报错时回退到最后一个真实已落盘事件序号重试。
 */
export async function executeTurnFork(params: {
  readonly seq: number;
  readonly reasonKind?: string | undefined;
  readonly sessionId?: string | undefined;
  readonly fallbackForkAt: (seq: number) => void;
  readonly uiWorkspace?: UiWorkspaceForkLike | undefined;
  readonly sessions?: SessionsBindingLike | undefined;
}): Promise<void> {
  const { seq, reasonKind, sessionId, fallbackForkAt, uiWorkspace, sessions } = params;
  if (
    reasonKind !== 'interrupted' ||
    sessionId === undefined ||
    typeof uiWorkspace?.forkSession !== 'function' ||
    typeof uiWorkspace?.openSession !== 'function'
  ) {
    fallbackForkAt(seq);
    return;
  }

  try {
    const childId = await uiWorkspace.forkSession(sessionId, undefined, { atSeq: seq });
    uiWorkspace.openSession(childId);
    return;
  } catch {
    // 冷读崩溃会话的合成 `turn/end` 未落盘，尝试回退到最后一个已落盘事件。
  }

  const entries = sessions?.binding(sessionId)?.eventSource?.getSnapshot()?.entries;
  const fallbackSeq = Array.isArray(entries)
    ? resolveInterruptedFallbackSeq(entries, seq)
    : undefined;
  if (fallbackSeq === undefined) return;

  try {
    const childId = await uiWorkspace.forkSession(sessionId, undefined, { atSeq: fallbackSeq });
    uiWorkspace.openSession(childId);
  } catch {
    // 分叉失败保持原会话视图不变，与宿主 forkAt 语义一致。
  }
}

/** 判断对象是否满足最小槽位注册表接口。 */
function isSlotsRegistryLike(value: unknown): value is SlotsRegistryLike {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.entries === 'function' && typeof record.subscribe === 'function';
}

/** 读取宿主服务（兼容 `ctx.get()` 与属性直接挂载）。 */
function readHostService<T>(ctx: Context, name: string): T | undefined {
  const host = ctx as unknown as { get?: (service: string) => unknown } & Record<string, unknown>;
  if (typeof host.get === 'function') {
    const viaGet = host.get(name);
    if (viaGet !== undefined) return viaGet as T;
  }
  return host[name] as T | undefined;
}

/** 构造包装 `ChatSnapshot` 的 `useChat` 选择器适配函数。 */
function createWrappedUseChat(selectFromChat: UseChatSelectorLike): UseChatSelectorLike {
  return <Selected,>(
    selector: (snapshot: ChatSnapshotLike) => Selected,
    equal?: (left: Selected, right: Selected) => boolean,
  ) => selectFromChat((snapshot) => selector(wrapChatSnapshotForTurnTail(snapshot)), equal);
}

/** 构造包装后的 `TurnTailNodeView` 组件，保留原组件全部样式、子槽位与用量面板。 */
function createWrappedTurnTailComponent(
  ctx: Context,
  original: unknown,
): ComponentType<TurnTailWrappedProps> {
  const OriginalTurnTail = original as ComponentType<TurnTailWrappedProps>;

  return memo(function ExtendedTurnTailNodeView(props: TurnTailWrappedProps) {
    const patchedNode = useMemo(() => patchTurnTailNode(props.node), [props.node]);
    const wrappedUseChat = useMemo(() => createWrappedUseChat(props.useChat), [props.useChat]);
    const reasonKind = props.node.location?.turn?.end?.data?.reason?.kind;
    const wrappedForkAt = useCallback(
      (seq: number) => {
        void executeTurnFork({
          seq,
          reasonKind,
          sessionId: props.sessionId,
          fallbackForkAt: props.forkAt,
          uiWorkspace: readHostService<UiWorkspaceForkLike>(ctx, 'uiWorkspace'),
          sessions: readHostService<SessionsBindingLike>(ctx, 'sessions'),
        });
      },
      [props.forkAt, props.sessionId, reasonKind],
    );

    return (
      <OriginalTurnTail
        {...props}
        node={patchedNode}
        useChat={wrappedUseChat}
        forkAt={wrappedForkAt}
      />
    );
  });
}

/**
 * 定位并可逆包装 `conversation.chat.node` 槽位内 `turn-tail` 条目的组件引用；
 * 停用或卸载时精确还原原组件并触发槽位刷新。
 */
export function installTurnTailPatch(
  slots: unknown,
  createWrapper: (original: unknown) => unknown,
  warn: (message: string) => void = warnExtendFork,
): () => void {
  if (!isSlotsRegistryLike(slots)) {
    warn('slots service unavailable; extend-turn-fork skipped');
    return () => undefined;
  }

  const patched = new Map<
    SlotEntryLike,
    { readonly original: unknown; readonly descriptor: PropertyDescriptor | undefined }
  >();
  let unsubscribed = false;

  const bumpVersion = (): void => {
    if (typeof slots.register !== 'function') return;
    try {
      if (slots.entries(CHAT_NODE_SLOT).length === 0) return;
      const dispose = slots.register(
        { name: CHAT_NODE_SLOT, key: REFRESH_BUMP_KEY, priority: 999999 },
        NOOP_COMPONENT,
      );
      dispose();
    } catch {
      // 槽位未声明或版本已不可刷新时静默跳过。
    }
  };

  const patchCurrent = (): void => {
    let entries: readonly SlotEntryLike[];
    try {
      entries = slots.entries(CHAT_NODE_SLOT);
    } catch (error) {
      warn(`failed to read chat node slot entries: ${String(error)}`);
      return;
    }

    let changed = false;
    for (const entry of entries) {
      if (entry?.options?.key !== TURN_TAIL_KEY) continue;
      if (patched.has(entry)) continue;

      const descriptor = Object.getOwnPropertyDescriptor(entry, 'component');
      if (descriptor === undefined && !Object.isExtensible(entry)) {
        warn('turn-tail slot entry is not extensible; extend-turn-fork skipped');
        continue;
      }
      if (
        descriptor !== undefined &&
        descriptor.configurable === false &&
        descriptor.writable !== true
      ) {
        warn('turn-tail slot entry is not modifiable; extend-turn-fork skipped');
        continue;
      }

      const original = entry.component;
      const wrapped = createWrapper(original);
      try {
        Object.defineProperty(
          entry,
          'component',
          descriptor === undefined
            ? { value: wrapped, configurable: true, enumerable: true, writable: true }
            : { ...descriptor, value: wrapped },
        );
      } catch (error) {
        warn(`failed to patch turn-tail slot entry: ${String(error)}`);
        continue;
      }
      patched.set(entry, { original, descriptor });
      changed = true;
    }

    if (changed) bumpVersion();
  };

  let unsubscribe: (() => void) | undefined;
  try {
    unsubscribe = slots.subscribe(CHAT_NODE_SLOT, patchCurrent);
  } catch (error) {
    warn(`failed to subscribe chat node slot: ${String(error)}`);
  }
  patchCurrent();

  return () => {
    if (unsubscribed) return;
    unsubscribed = true;
    if (unsubscribe !== undefined) {
      try {
        unsubscribe();
      } catch (error) {
        warn(`failed to unsubscribe chat node slot: ${String(error)}`);
      }
      unsubscribe = undefined;
    }

    let restored = false;
    for (const [entry, record] of patched) {
      try {
        if (record.descriptor === undefined) {
          Reflect.deleteProperty(entry, 'component');
        } else {
          Object.defineProperty(entry, 'component', record.descriptor);
        }
        restored = true;
      } catch (error) {
        warn(`failed to restore turn-tail slot entry: ${String(error)}`);
      }
    }
    patched.clear();
    if (restored) bumpVersion();
  };
}

/**
 * 挂载「拓展 Turn Fork」能力，在子插件停用或开关关闭时完整还原宿主组件。
 * @param ctx - 子插件上下文。
 */
export function installExtendTurnFork(ctx: Context): void {
  const slots = readHostService<SlotsRegistryLike>(ctx, 'slots');
  ctx.effect(
    () => installTurnTailPatch(slots, (original) => createWrappedTurnTailComponent(ctx, original)),
    'dsh-plugin-practical-tool-bundle: extend turn fork',
  );
}
