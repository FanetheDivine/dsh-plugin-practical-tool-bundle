// 工具变更协调器测试：同轮事件微任务合批、自写入屏蔽、异常隔离、幂等卸载、代理归一与共享影子能力边界。
import { describe, expect, it, vi } from 'vitest';

import {
  bindToolsChangeHost,
  notifyShellToolsChanged,
  readShadowCapabilities,
  readToolsChangeProbe,
  recordAgentOptimizationProbe,
  registerShadowCapability,
  releaseScopedShellShadow,
  resetToolsChangeProbe,
  subscribeToolsChange,
  suppressToolsChange,
  type ToolsChangeEventHost,
} from '../src/tool-change-coordinator.ts';

/** 构造只保留 `agents` 与 `tools/change` 监听的宿主模拟。 */
function makeHost(): ToolsChangeEventHost & {
  emit(event: string): void;
  registrations(): number;
  unregistrations(): number;
  activeHostListeners(): number;
} {
  const listeners = new Set<(...args: never[]) => unknown>();
  let registerCount = 0;
  let unregisterCount = 0;
  return {
    agents: {},
    on(event: string, listener: (...args: never[]) => unknown) {
      if (event !== 'tools/change') return () => undefined;
      registerCount += 1;
      listeners.add(listener);
      return () => {
        unregisterCount += 1;
        listeners.delete(listener);
      };
    },
    emit(event: string) {
      if (event !== 'tools/change') return;
      for (const listener of [...listeners]) listener();
    },
    registrations: () => registerCount,
    unregistrations: () => unregisterCount,
    activeHostListeners: () => listeners.size,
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

  it('同一批次中前序监听注销后续监听时，被注销的监听不再执行', async () => {
    const host = makeHost();
    const calls: string[] = [];
    let offB: (() => void) | undefined;
    const offA = subscribeToolsChange(
      host,
      () => {
        calls.push('a');
        offB?.();
      },
      'capA',
    );
    offB = subscribeToolsChange(host, () => calls.push('b'), 'capB');

    host.emit('tools/change');
    await flushMicrotask();
    expect(calls).toEqual(['a']);
    expect(readToolsChangeProbe(host.agents)).toMatchObject({
      activeListeners: 1,
      listenerRuns: 1,
      syncs: { capA: 1 },
    });
    offA();
  });

  it('重复调用卸载函数幂等，不影响其他订阅也不重复卸载宿主监听', async () => {
    const host = makeHost();
    const calls: string[] = [];
    const offA = subscribeToolsChange(host, () => calls.push('a'));
    const offB = subscribeToolsChange(host, () => calls.push('b'));

    offA();
    offA();
    expect(host.activeHostListeners()).toBe(1);
    expect(host.unregistrations()).toBe(0);

    host.emit('tools/change');
    await flushMicrotask();
    expect(calls).toEqual(['b']);

    offB();
    offB();
    expect(host.activeHostListeners()).toBe(0);
    expect(host.unregistrations()).toBe(1);
  });

  it('宿主 on 未返回清理函数时卸载不抛错', () => {
    const host: ToolsChangeEventHost = {
      agents: {},
      on: () => undefined,
    };
    const off = subscribeToolsChange(host, () => undefined);
    expect(() => off()).not.toThrow();
    expect(() => off()).not.toThrow();
  });

  it('监听器抛错时其余监听器继续执行、错误计数递增，且后续批次可正常刷新', () => {
    const host = makeHost();
    const queued: Array<() => void> = [];
    const spy = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((callback) => {
      queued.push(callback);
    });
    try {
      const order: string[] = [];
      const firstError = new Error('boom-a');
      const secondError = new Error('boom-c');

      const offA = subscribeToolsChange(
        host,
        () => {
          order.push('a');
          throw firstError;
        },
        'capA',
      );
      const offB = subscribeToolsChange(
        host,
        () => {
          order.push('b');
        },
        'capB',
      );
      const offC = subscribeToolsChange(
        host,
        () => {
          order.push('c');
          throw secondError;
        },
        'capC',
      );

      host.emit('tools/change');
      expect(queued).toHaveLength(1);
      const flushFirst = queued.shift() as () => void;
      expect(() => flushFirst()).toThrow(firstError);
      expect(order).toEqual(['a', 'b', 'c']);
      expect(readToolsChangeProbe(host.agents)).toMatchObject({
        batchesFlushed: 1,
        listenerRuns: 3,
        errors: 2,
        syncs: { capA: 1, capB: 1, capC: 1 },
      });

      offA();
      offC();
      host.emit('tools/change');
      expect(queued).toHaveLength(1);
      const flushSecond = queued.shift() as () => void;
      expect(() => flushSecond()).not.toThrow();
      expect(order).toEqual(['a', 'b', 'c', 'b']);
      expect(readToolsChangeProbe(host.agents)).toMatchObject({
        batchesFlushed: 2,
        listenerRuns: 4,
        errors: 2,
        syncs: { capA: 1, capB: 2, capC: 1 },
      });
      offB();
    } finally {
      spy.mockRestore();
    }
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

  it('不同宿主的探针互不串扰，未创建状态时读取与重置均返回 null', () => {
    const hostA = makeHost();
    const hostB = makeHost();
    expect(readToolsChangeProbe(hostA.agents)).toBeNull();
    expect(resetToolsChangeProbe(hostA.agents)).toBeNull();
    subscribeToolsChange(hostA, () => undefined, 'slimToolSchema');
    subscribeToolsChange(hostB, () => undefined, 'slimToolSchema');
    hostA.emit('tools/change');
    const probeA = readToolsChangeProbe(hostA.agents);
    const probeB = readToolsChangeProbe(hostB.agents);
    expect(probeA?.toolsChangeEvents).toBe(1);
    expect(probeB?.toolsChangeEvents).toBe(0);
  });

  it('recordAgentOptimizationProbe 累加特性计数并返回隔离副本', () => {
    const host = makeHost();
    recordAgentOptimizationProbe(host, 'shadowRewrite');
    recordAgentOptimizationProbe(host, 'shadowRewrite', 3);
    recordAgentOptimizationProbe(host, 'workdirPatch', 2);

    const snap = readToolsChangeProbe(host.agents);
    expect(snap?.features).toEqual({ shadowRewrite: 4, workdirPatch: 2 });

    // 修改返回副本不影响内部探针状态。
    (snap?.features as Record<string, number>).shadowRewrite = 999;
    expect(readToolsChangeProbe(host.agents)?.features).toEqual({
      shadowRewrite: 4,
      workdirPatch: 2,
    });

    expect(resetToolsChangeProbe(host.agents)?.features).toEqual({});
  });
});

describe('可追踪服务代理身份', () => {
  it('同一 agents 服务经不同 Cordis 代理访问时共享协调与探针状态', async () => {
    const base = {};
    const proxyOf = () =>
      new Proxy(base, {
        get(target, prop, receiver) {
          if (prop === Symbol.for('cordis.original')) return target;
          return Reflect.get(target, prop, receiver);
        },
      });
    const listeners = new Set<(...args: never[]) => unknown>();
    const host = (agents: object): ToolsChangeEventHost => ({
      agents,
      on(event: string, listener: (...args: never[]) => unknown) {
        if (event !== 'tools/change') return () => undefined;
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    });
    const hostA = host(proxyOf());
    const hostB = host(proxyOf());
    const calls: string[] = [];
    subscribeToolsChange(hostA, () => calls.push('a'), 'slimToolSchema');
    subscribeToolsChange(hostB, () => calls.push('b'), 'jobBackgroundWait');
    const emit = () => {
      for (const listener of [...listeners]) listener();
    };
    suppressToolsChange(hostA, () => emit());
    await flushMicrotask();
    expect(calls).toEqual([]);
    emit();
    await flushMicrotask();
    expect(calls).toEqual(['a', 'b']);
    const snapshot = readToolsChangeProbe(proxyOf());
    expect(snapshot?.toolsChangeEvents).toBe(2);
    expect(snapshot?.suppressedEvents).toBe(1);
    expect(snapshot?.activeListeners).toBe(2);
    expect(resetToolsChangeProbe(proxyOf())?.toolsChangeEvents).toBe(0);
  });
});

describe('根行宿主监听绑定', () => {
  it('能力订阅释放后宿主监听仍在，绑定释放后恢复按需注册', async () => {
    const host = makeHost();
    const unbind = bindToolsChangeHost(host);
    expect(host.registrations()).toBe(1);
    const calls: string[] = [];
    const offA = subscribeToolsChange(host, () => calls.push('a'));
    const offB = subscribeToolsChange(host, () => calls.push('b'));
    expect(host.registrations()).toBe(1);
    offA();
    offB();
    expect(host.registrations()).toBe(1);
    expect(host.activeHostListeners()).toBe(1);
    const offC = subscribeToolsChange(host, () => calls.push('c'));
    expect(host.registrations()).toBe(1);
    host.emit('tools/change');
    await flushMicrotask();
    expect(calls).toEqual(['c']);
    unbind();
    offC();
    expect(host.activeHostListeners()).toBe(0);
    const offD = subscribeToolsChange(host, () => calls.push('d'));
    expect(host.registrations()).toBe(2);
    host.emit('tools/change');
    await flushMicrotask();
    expect(calls).toEqual(['c', 'd']);
    offD();
  });

  it('重复释放单个根绑定幂等，不提前释放其余活跃绑定', () => {
    const host = makeHost();
    const unbindFirst = bindToolsChangeHost(host);
    const unbindSecond = bindToolsChangeHost(host);
    expect(host.registrations()).toBe(1);

    unbindFirst();
    unbindFirst();
    expect(host.activeHostListeners()).toBe(1);
    expect(host.unregistrations()).toBe(0);

    unbindSecond();
    unbindSecond();
    expect(host.activeHostListeners()).toBe(0);
    expect(host.unregistrations()).toBe(1);
  });
});

describe('共享影子能力协调', () => {
  it('默认读取全关闭，返回副本与内部状态隔离', () => {
    const host = makeHost();
    const initial = readShadowCapabilities(host);
    expect(initial).toEqual({ slimToolSchema: false, changeWorkdir: false });

    (initial as Record<string, boolean>).slimToolSchema = true;
    expect(readShadowCapabilities(host)).toEqual({ slimToolSchema: false, changeWorkdir: false });
  });

  it('登记与注销影子能力时通知互补能力重算，且重复注销幂等', () => {
    const host = makeHost();
    const slimSync = vi.fn();
    const workdirSync = vi.fn();

    const unregSlim = registerShadowCapability(host, 'slimToolSchema', { onSync: slimSync });
    expect(readShadowCapabilities(host)).toEqual({ slimToolSchema: true, changeWorkdir: false });
    expect(slimSync).not.toHaveBeenCalled();

    const unregWorkdir = registerShadowCapability(host, 'changeWorkdir', { onSync: workdirSync });
    expect(readShadowCapabilities(host)).toEqual({ slimToolSchema: true, changeWorkdir: true });
    expect(slimSync).toHaveBeenCalledTimes(1);
    expect(workdirSync).not.toHaveBeenCalled();

    unregWorkdir();
    expect(readShadowCapabilities(host)).toEqual({ slimToolSchema: true, changeWorkdir: false });
    expect(slimSync).toHaveBeenCalledTimes(2);

    // 重复注销不重复触发互补能力同步。
    unregWorkdir();
    expect(slimSync).toHaveBeenCalledTimes(2);

    unregSlim();
    expect(readShadowCapabilities(host)).toEqual({ slimToolSchema: false, changeWorkdir: false });
    expect(workdirSync).not.toHaveBeenCalled();
  });

  it('同能力覆盖登记后，旧清理函数不误删新回调', () => {
    const host = makeHost();
    const staleRelease = vi.fn();
    const freshRelease = vi.fn();
    const agent = { id: 'a1' };

    const unregStale = registerShadowCapability(host, 'slimToolSchema', {
      onReleaseTool: staleRelease,
    });
    const unregFresh = registerShadowCapability(host, 'slimToolSchema', {
      onReleaseTool: freshRelease,
    });

    unregStale();
    releaseScopedShellShadow(host, agent, 'bash');
    expect(staleRelease).not.toHaveBeenCalled();
    expect(freshRelease).toHaveBeenCalledTimes(1);
    expect(freshRelease).toHaveBeenCalledWith(agent, 'bash');

    unregFresh();
    releaseScopedShellShadow(host, agent, 'bash');
    expect(freshRelease).toHaveBeenCalledTimes(1);
  });

  it('notifyShellToolsChanged 优先通知 changeWorkdir，卸载后回退到 slimToolSchema', () => {
    const host = makeHost();
    const agent = { id: 'session-1' };
    const slimSync = vi.fn();
    const workdirSync = vi.fn();

    // 未登记任何能力时静默空转。
    expect(() => notifyShellToolsChanged(host, agent)).not.toThrow();

    const unregSlim = registerShadowCapability(host, 'slimToolSchema', { onSync: slimSync });
    notifyShellToolsChanged(host, agent);
    expect(slimSync).toHaveBeenCalledTimes(1);
    expect(slimSync).toHaveBeenLastCalledWith(agent);

    const unregWorkdir = registerShadowCapability(host, 'changeWorkdir', { onSync: workdirSync });
    slimSync.mockClear();
    notifyShellToolsChanged(host, agent);
    expect(workdirSync).toHaveBeenCalledTimes(1);
    expect(workdirSync).toHaveBeenLastCalledWith(agent);
    expect(slimSync).not.toHaveBeenCalled();

    notifyShellToolsChanged(host);
    expect(workdirSync).toHaveBeenCalledTimes(2);
    expect(workdirSync).toHaveBeenLastCalledWith(undefined);

    unregWorkdir();
    slimSync.mockClear();
    notifyShellToolsChanged(host, agent);
    expect(slimSync).toHaveBeenCalledTimes(1);
    expect(slimSync).toHaveBeenLastCalledWith(agent);

    unregSlim();
    slimSync.mockClear();
    notifyShellToolsChanged(host, agent);
    expect(slimSync).not.toHaveBeenCalled();
  });

  it('releaseScopedShellShadow 广播全部活跃回调，跳过缺省回调与已卸载能力，并隔离不同宿主', () => {
    const hostA = makeHost();
    const hostB = makeHost();
    const agent = { id: 'session-2' };
    const releaseSlim = vi.fn();
    const releaseOtherHost = vi.fn();

    const unregSlim = registerShadowCapability(hostA, 'slimToolSchema', {
      onReleaseTool: releaseSlim,
    });
    const unregWorkdir = registerShadowCapability(hostA, 'changeWorkdir', {});
    const unregOther = registerShadowCapability(hostB, 'slimToolSchema', {
      onReleaseTool: releaseOtherHost,
    });

    releaseScopedShellShadow(hostA, agent, 'pwsh');
    expect(releaseSlim).toHaveBeenCalledTimes(1);
    expect(releaseSlim).toHaveBeenCalledWith(agent, 'pwsh');
    expect(releaseOtherHost).not.toHaveBeenCalled();

    unregSlim();
    releaseScopedShellShadow(hostA, agent, 'bash');
    expect(releaseSlim).toHaveBeenCalledTimes(1);

    unregWorkdir();
    unregOther();
  });
});
