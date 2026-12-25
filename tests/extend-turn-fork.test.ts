// 拓展 Turn Fork 纯逻辑与边界测试：节点解锁、快照变换、冷读 interrupted 回退边界与槽位可逆包装。
import { describe, expect, it, vi } from 'vitest';

import {
  CHAT_NODE_SLOT,
  type ChatSnapshotLike,
  executeTurnFork,
  installTurnTailPatch,
  patchTurnTailNode,
  resolveInterruptedFallbackSeq,
  type SessionEventEntryLike,
  type SlotEntryLike,
  type SlotsRegistryLike,
  type TurnTailNodeLike,
  wrapChatSnapshotForTurnTail,
} from '../src/client/extend-turn-fork.tsx';

/** 造一个最小 TurnTailNode。 */
function makeTurnTailNode(
  overrides: {
    branchUnavailable?: boolean;
    seq?: number;
    closingSeq?: number | null;
    reasonKind?: string;
  } = {},
): TurnTailNodeLike {
  const seq = overrides.seq ?? 12;
  return {
    kind: 'turn-tail',
    data: {
      turn: 1,
      seq,
      closing:
        overrides.closingSeq === null
          ? null
          : { finalNode: { seq: overrides.closingSeq ?? 8, messageId: 'msg-1' } },
      branchUnavailable: overrides.branchUnavailable ?? true,
    },
    location: {
      kind: 'turn',
      turn: {
        turn: 1,
        end: {
          seq,
          data: {
            reason: overrides.reasonKind === undefined ? undefined : { kind: overrides.reasonKind },
          },
        },
      },
    },
  };
}

/** 造一个可控 SlotCore 假表（仅测试纯逻辑接口边界）。 */
function makeSlotRegistry(initialEntries: SlotEntryLike[] = []) {
  let entries = [...initialEntries];
  const listeners = new Set<() => void>();
  let registerCalls = 0;
  let disposedCalls = 0;

  const registry: SlotsRegistryLike = {
    entries(key) {
      return key === CHAT_NODE_SLOT ? entries : [];
    },
    subscribe(key, listener) {
      if (key === CHAT_NODE_SLOT) listeners.add(listener);
      return () => {
        if (key === CHAT_NODE_SLOT) listeners.delete(listener);
      };
    },
    register(options, component) {
      registerCalls += 1;
      const temp: SlotEntryLike = {
        component,
        options: { key: options.key, priority: options.priority },
      };
      entries = [...entries, temp];
      return () => {
        disposedCalls += 1;
        entries = entries.filter((item) => item !== temp);
      };
    },
  };

  return {
    registry,
    emit(nextEntries: SlotEntryLike[]) {
      entries = nextEntries;
      for (const listener of [...listeners]) listener();
    },
    get listenerCount() {
      return listeners.size;
    },
    get registerCalls() {
      return registerCalls;
    },
    get disposedCalls() {
      return disposedCalls;
    },
  };
}

describe('patchTurnTailNode', () => {
  it('将 branchUnavailable=true 转为 false，其余场景保持原引用', () => {
    const unavailable = makeTurnTailNode({ branchUnavailable: true });
    const patched = patchTurnTailNode(unavailable);
    expect(patched).not.toBe(unavailable);
    expect(patched.data.branchUnavailable).toBe(false);
    expect(patched.data.seq).toBe(12);
    expect(patched.data.closing?.finalNode.seq).toBe(8);

    const available = makeTurnTailNode({ branchUnavailable: false });
    expect(patchTurnTailNode(available)).toBe(available);
  });
});

describe('wrapChatSnapshotForTurnTail', () => {
  it('覆写 nodes.get() 返回节点的 anchorSeq 为 -Infinity 且按快照引用缓存', () => {
    const rawNode = {
      kind: 'turn-error',
      anchorSeq: 15,
      data: { blocks: [{ kind: 'text', text: 'hi' }] },
    };
    const snapshot: ChatSnapshotLike = {
      timeline: { turnOrder: [1] },
      nodes: {
        get: (key) => (key === 'err-1' ? rawNode : undefined),
      },
    };

    const wrappedA = wrapChatSnapshotForTurnTail(snapshot);
    const wrappedB = wrapChatSnapshotForTurnTail(snapshot);
    expect(wrappedA).toBe(wrappedB);
    expect(wrappedA.timeline).toBe(snapshot.timeline);
    expect(wrappedA.nodes.get('missing')).toBeUndefined();

    const projected = wrappedA.nodes.get('err-1');
    expect(projected?.anchorSeq).toBe(Number.NEGATIVE_INFINITY);
    expect(projected?.kind).toBe('turn-error');
    expect(projected?.data).toBe(rawNode.data);
    expect(rawNode.anchorSeq).toBe(15);
  });
});

describe('resolveInterruptedFallbackSeq', () => {
  it('跳过冷读内存合成的 tool/result、step/end 与 interrupted turn/end，返回最后一个真实事件 seq', () => {
    const entries: SessionEventEntryLike[] = [
      { type: 'event', event: { type: 'turn/start', seq: 0, time: 100, data: { turn: 1 } } },
      {
        type: 'event',
        event: { type: 'assistant/message', seq: 1, time: 110, data: { turn: 1, step: 1 } },
      },
      {
        type: 'event',
        event: { type: 'tool/call', seq: 2, time: 120, data: { turn: 1, step: 1 } },
      },
      { type: 'transient', event: { type: 'assistant/live-chunk', seq: 2.5, time: 125 } },
      {
        type: 'event',
        event: {
          type: 'tool/result',
          seq: 3,
          time: 120,
          data: { turn: 1, step: 1, message: { id: 'interrupted-tool-result-call1-3' } },
        },
      },
      { type: 'event', event: { type: 'step/end', seq: 4, time: 120, data: { turn: 1, step: 1 } } },
      {
        type: 'event',
        event: {
          type: 'turn/end',
          seq: 5,
          time: 120,
          data: { turn: 1, reason: { kind: 'interrupted' } },
        },
      },
    ];

    expect(resolveInterruptedFallbackSeq(entries, 5)).toBe(2);
  });

  it('无合成工具结果且仅合成 step/end 与 turn/end 时同样回到真实事件', () => {
    const entries: SessionEventEntryLike[] = [
      { type: 'event', event: { type: 'turn/start', seq: 0, time: 100, data: { turn: 1 } } },
      {
        type: 'event',
        event: { type: 'step/start', seq: 1, time: 105, data: { turn: 1, step: 1 } },
      },
      { type: 'event', event: { type: 'step/end', seq: 2, time: 105, data: { turn: 1, step: 1 } } },
      {
        type: 'event',
        event: {
          type: 'turn/end',
          seq: 3,
          time: 105,
          data: { turn: 1, reason: { kind: 'interrupted' } },
        },
      },
    ];

    expect(resolveInterruptedFallbackSeq(entries, 3)).toBe(1);
  });

  it('不跳过正常工具结果，且非 interrupted 或缺失目标事件时返回 undefined', () => {
    const entries: SessionEventEntryLike[] = [
      { type: 'event', event: { type: 'turn/start', seq: 0, time: 100, data: { turn: 1 } } },
      {
        type: 'event',
        event: {
          type: 'tool/result',
          seq: 1,
          time: 120,
          data: { turn: 1, step: 1, message: { id: 'real-tool-result-1' } },
        },
      },
      {
        type: 'event',
        event: {
          type: 'turn/end',
          seq: 2,
          time: 120,
          data: { turn: 1, reason: { kind: 'interrupted' } },
        },
      },
      {
        type: 'event',
        event: {
          type: 'turn/end',
          seq: 3,
          time: 130,
          data: { turn: 2, reason: { kind: 'error' } },
        },
      },
    ];

    expect(resolveInterruptedFallbackSeq(entries, 2)).toBe(1);
    expect(resolveInterruptedFallbackSeq(entries, 3)).toBeUndefined();
    expect(resolveInterruptedFallbackSeq(entries, 99)).toBeUndefined();
  });
});

describe('executeTurnFork', () => {
  it('非 interrupted 结束轮次直接委托宿主 forkAt', async () => {
    const fallbackForkAt = vi.fn();
    const forkSession = vi.fn();
    await executeTurnFork({
      seq: 10,
      reasonKind: 'error',
      sessionId: 'sess-1',
      fallbackForkAt,
      uiWorkspace: { forkSession, openSession: vi.fn() },
    });

    expect(fallbackForkAt).toHaveBeenCalledWith(10);
    expect(forkSession).not.toHaveBeenCalled();
  });

  it('interrupted 优先以 turn/end seq 成功时不回退；仅在失败时跳过合成尾事件重试并打开子会话', async () => {
    const openSession = vi.fn();
    const forkSession = vi.fn().mockResolvedValueOnce('child-direct');
    await executeTurnFork({
      seq: 5,
      reasonKind: 'interrupted',
      sessionId: 'sess-1',
      fallbackForkAt: vi.fn(),
      uiWorkspace: { forkSession, openSession },
      sessions: {
        binding: () => ({
          eventSource: {
            getSnapshot: () => ({ entries: [] }),
          },
        }),
      },
    });
    expect(forkSession).toHaveBeenCalledTimes(1);
    expect(forkSession).toHaveBeenCalledWith('sess-1', undefined, { atSeq: 5 });
    expect(openSession).toHaveBeenCalledWith('child-direct');

    const openRetry = vi.fn();
    const forkRetry = vi
      .fn()
      .mockRejectedValueOnce(new Error('INVALID_BOUNDARY'))
      .mockResolvedValueOnce('child-fallback');
    await executeTurnFork({
      seq: 4,
      reasonKind: 'interrupted',
      sessionId: 'sess-2',
      fallbackForkAt: vi.fn(),
      uiWorkspace: { forkSession: forkRetry, openSession: openRetry },
      sessions: {
        binding: () => ({
          eventSource: {
            getSnapshot: () => ({
              entries: [
                {
                  type: 'event',
                  event: { type: 'turn/start', seq: 0, time: 10, data: { turn: 1 } },
                },
                {
                  type: 'event',
                  event: { type: 'assistant/message', seq: 1, time: 20, data: { turn: 1 } },
                },
                {
                  type: 'event',
                  event: {
                    type: 'tool/result',
                    seq: 2,
                    time: 20,
                    data: { turn: 1, message: { id: 'interrupted-tool-result-x-2' } },
                  },
                },
                { type: 'event', event: { type: 'step/end', seq: 3, time: 20, data: { turn: 1 } } },
                {
                  type: 'event',
                  event: {
                    type: 'turn/end',
                    seq: 4,
                    time: 20,
                    data: { turn: 1, reason: { kind: 'interrupted' } },
                  },
                },
              ],
            }),
          },
        }),
      },
    });
    expect(forkRetry).toHaveBeenNthCalledWith(1, 'sess-2', undefined, { atSeq: 4 });
    expect(forkRetry).toHaveBeenNthCalledWith(2, 'sess-2', undefined, { atSeq: 1 });
    expect(openRetry).toHaveBeenCalledWith('child-fallback');
  });
});

describe('installTurnTailPatch', () => {
  it('定位并包装 turn-tail 条目，卸载时精确还原原组件且支持晚注册与幂等恢复', () => {
    const OriginalComp = function OriginalTurnTail() {
      return null;
    };
    const WrappedComp = function WrappedTurnTail() {
      return null;
    };
    const entry: SlotEntryLike = {
      component: OriginalComp,
      options: { key: 'turn-tail' },
    };
    const slotHost = makeSlotRegistry([]);
    const warn = vi.fn();

    const restore = installTurnTailPatch(
      slotHost.registry,
      (orig) => {
        expect(orig).toBe(OriginalComp);
        return WrappedComp;
      },
      warn,
    );
    expect(slotHost.listenerCount).toBe(1);
    expect(slotHost.registerCalls).toBe(0);

    slotHost.emit([entry]);
    expect(entry.component).toBe(WrappedComp);
    expect(slotHost.registerCalls).toBe(1);
    expect(slotHost.disposedCalls).toBe(1);

    restore();
    restore();
    expect(entry.component).toBe(OriginalComp);
    expect(slotHost.listenerCount).toBe(0);
    expect(slotHost.registerCalls).toBe(2);
    expect(slotHost.disposedCalls).toBe(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it('slots 缺失或条目冻结时安全跳过并告警', () => {
    const warn = vi.fn();
    expect(installTurnTailPatch({}, (c) => c, warn)).toBeTypeOf('function');
    expect(warn).toHaveBeenCalledWith('slots service unavailable; extend-turn-fork skipped');

    const OriginalComp = () => null;
    const frozenEntry = Object.freeze({
      component: OriginalComp,
      options: { key: 'turn-tail' },
    }) as SlotEntryLike;
    const { registry } = makeSlotRegistry([frozenEntry]);
    installTurnTailPatch(registry, () => () => null, warn)();
    expect(frozenEntry.component).toBe(OriginalComp);
    expect(warn).toHaveBeenCalledWith(
      'turn-tail slot entry is not modifiable; extend-turn-fork skipped',
    );
  });
});
