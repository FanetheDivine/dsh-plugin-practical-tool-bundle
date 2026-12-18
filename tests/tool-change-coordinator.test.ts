// 工具变更协调器测试：同轮事件微任务合批、自写入屏蔽、异常恢复、释放订阅与多宿主隔离。
import { describe, expect, it } from 'vitest';

import {
  readToolsChangeProbe,
  resetToolsChangeProbe,
  subscribeToolsChange,
  suppressToolsChange,
  type ToolsChangeHost,
} from '../src/tool-change-coordinator.ts';

/** 构造只保留 `agents` 与 `tools/change` 监听的宿主模拟。 */
function makeHost(): ToolsChangeHost & { emit(event: string): void } {
  const listeners = new Set<(...args: never[]) => unknown>();
  return {
    agents: {},
    on(event, listener) {
      if (event !== 'tools/change') return () => undefined;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(event) {
      if (event !== 'tools/change') return;
      for (const listener of [...listeners]) listener();
    },
  };
}

/** 等待微任务刷新完成。 */
async function flushMicrotask(): Promise<void> {
  await Promise.resolve();
}

describe('subscribeToolsChange', () => {
  it('同一轮同步发出多次事件时只在微任务刷新回调一次', async () => {
    const host = makeHost();
    let calls = 0;
    const off = subscribeToolsChange(host, () => {
      calls += 1;
    });

    host.emit('tools/change');
    host.emit('tools/change');
    host.emit('tools/change');
    expect(calls).toBe(0);

    await flushMicrotask();
    expect(calls).toBe(1);

    host.emit('tools/change');
    await flushMicrotask();
    expect(calls).toBe(2);
    off();
  });

  it('多个订阅共享同一次合批刷新，释放后只保留其余订阅', async () => {
    const host = makeHost();
    const calls: string[] = [];
    const offA = subscribeToolsChange(host, () => calls.push('a'));
    subscribeToolsChange(host, () => calls.push('b'));

    host.emit('tools/change');
    host.emit('tools/change');
    await flushMicrotask();
    expect(calls).toEqual(['a', 'b']);

    offA();
    host.emit('tools/change');
    await flushMicrotask();
    expect(calls).toEqual(['a', 'b', 'b']);
  });

  it('释放全部订阅后不再回调，待执行微任务为空转', async () => {
    const host = makeHost();
    let calls = 0;
    const off = subscribeToolsChange(host, () => {
      calls += 1;
    });
    host.emit('tools/change');
    off();
    await flushMicrotask();
    expect(calls).toBe(0);
  });
});

describe('suppressToolsChange', () => {
  it('屏蔽区间内同步发出的工具变更事件不触发刷新', async () => {
    const host = makeHost();
    let calls = 0;
    subscribeToolsChange(host, () => {
      calls += 1;
    });

    suppressToolsChange(host, () => {
      host.emit('tools/change');
      suppressToolsChange(host, () => host.emit('tools/change'));
    });
    await flushMicrotask();
    expect(calls).toBe(0);

    host.emit('tools/change');
    await flushMicrotask();
    expect(calls).toBe(1);
  });

  it('屏蔽区间抛出异常后深度恢复，后续外部事件仍能刷新', async () => {
    const host = makeHost();
    let calls = 0;
    subscribeToolsChange(host, () => {
      calls += 1;
    });

    expect(() =>
      suppressToolsChange(host, () => {
        host.emit('tools/change');
        throw new Error('write failed');
      }),
    ).toThrow('write failed');
    await flushMicrotask();
    expect(calls).toBe(0);

    host.emit('tools/change');
    await flushMicrotask();
    expect(calls).toBe(1);
  });

  it('返回被包裹操作的返回值', () => {
    const host = makeHost();
    expect(suppressToolsChange(host, () => 42)).toBe(42);
  });
});

describe('多宿主隔离', () => {
  it('不同宿主实例的订阅、合批与屏蔽深度互不影响', async () => {
    const hostA = makeHost();
    const hostB = makeHost();
    const callsA: number[] = [];
    const callsB: number[] = [];
    subscribeToolsChange(hostA, () => callsA.push(1));
    subscribeToolsChange(hostB, () => callsB.push(2));

    suppressToolsChange(hostA, () => {
      hostA.emit('tools/change');
      hostB.emit('tools/change');
    });
    await flushMicrotask();
    expect(callsA).toEqual([]);
    expect(callsB).toEqual([2]);

    hostA.emit('tools/change');
    await flushMicrotask();
    expect(callsA).toEqual([1]);
    expect(callsB).toEqual([2]);
  });
});

describe('工具变更探针', () => {
  it('记录事件、屏蔽、批次、监听调用与每能力同步次数', async () => {
    const host = makeHost();
    subscribeToolsChange(host, () => undefined, 'slimToolSchema');
    subscribeToolsChange(host, () => undefined, 'jobBackgroundWait');
    host.emit('tools/change');
    host.emit('tools/change');
    await flushMicrotask();

    const snapshot = readToolsChangeProbe(host.agents);
    expect(snapshot).toMatchObject({
      activeListeners: 2,
      toolsChangeEvents: 2,
      suppressedEvents: 0,
      batchesScheduled: 1,
      batchesFlushed: 1,
      listenerRuns: 2,
      maxListenersPerBatch: 2,
      errors: 0,
      syncs: { slimToolSchema: 1, jobBackgroundWait: 1 },
    });
    expect(snapshot?.flushDurationMaxMs).toBeGreaterThanOrEqual(0);
    expect(snapshot?.syncDurationMaxMs).toBeGreaterThanOrEqual(0);
    expect(typeof snapshot?.lastFlushAt).toBe('number');

    suppressToolsChange(host, () => host.emit('tools/change'));
    await flushMicrotask();
    expect(readToolsChangeProbe(host.agents)).toMatchObject({
      toolsChangeEvents: 3,
      suppressedEvents: 1,
      batchesScheduled: 1,
      batchesFlushed: 1,
    });

    const reset = resetToolsChangeProbe(host.agents);
    expect(reset).toMatchObject({
      activeListeners: 2,
      toolsChangeEvents: 0,
      suppressedEvents: 0,
      batchesScheduled: 0,
      batchesFlushed: 0,
      listenerRuns: 0,
      lastFlushAt: null,
      syncs: {},
      features: {},
    });
  });

  it('不同宿主的探针互不串扰，未创建状态时返回 null', () => {
    const hostA = makeHost();
    const hostB = makeHost();
    expect(readToolsChangeProbe(hostA.agents)).toBeNull();
    subscribeToolsChange(hostA, () => undefined, 'slimToolSchema');
    subscribeToolsChange(hostB, () => undefined, 'slimToolSchema');
    hostA.emit('tools/change');
    const probeA = readToolsChangeProbe(hostA.agents);
    const probeB = readToolsChangeProbe(hostB.agents);
    expect(probeA?.toolsChangeEvents).toBe(1);
    expect(probeB?.toolsChangeEvents).toBe(0);
  });
});
