// 「Agent优化」探针单元测试：快照聚合、计数递增与重置、门控校验及参数边界处理。
import { describe, expect, it } from 'vitest';

import {
  AGENT_OPTIMIZATION_PROBE_PATH,
  handleAgentOptimizationProbeRequest,
} from '../src/agent-optimization/probe.ts';
import {
  readToolsChangeProbe,
  recordAgentOptimizationProbe,
  resetToolsChangeProbe,
  subscribeToolsChange,
  suppressToolsChange,
  type ToolsChangeEventHost,
} from '../src/tool-change-coordinator.ts';

/** 启用探针写动作的测试环境变量。 */
const PROBE_ENV = { DSH_PRACTICAL_TOOLS_PROBE: '1' } as NodeJS.ProcessEnv;

/** 构造仅包含 `agents` 与 `tools/change` 监听的最小宿主。 */
function makeProbeHost(agents: readonly unknown[] = []) {
  const listeners = new Set<(...args: never[]) => unknown>();
  const service = { list: () => agents };
  const host: ToolsChangeEventHost = {
    agents: service,
    on(event, listener) {
      if (event !== 'tools/change') return () => undefined;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const requestHost = {
    get(serviceName: string) {
      return serviceName === 'agents' ? service : undefined;
    },
  };
  const emit = (): void => {
    for (const listener of [...listeners]) listener();
  };
  return { host, service, requestHost, emit };
}

/** 构造发往探针处理函数的最小请求对象。 */
function makeProbeRequest(method: string, body?: unknown): Request {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { 'content-type': 'application/json' };
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  return new Request(`http://127.0.0.1${AGENT_OPTIMIZATION_PROBE_PATH}`, init);
}

/** 等待当前微任务队列刷新完成。 */
async function flushMicrotask(): Promise<void> {
  await Promise.resolve();
}

describe('探针快照聚合与计数重置', () => {
  it('累加能力计数、事件与屏蔽计数，快照返回独立副本且支持重置后继续累计', async () => {
    const { host, service, emit } = makeProbeHost();
    expect(readToolsChangeProbe(service)).toBeNull();

    subscribeToolsChange(host, () => undefined, 'slimToolSchema');
    subscribeToolsChange(host, () => undefined, 'jobBackgroundWait');
    recordAgentOptimizationProbe(host, 'slimShadowsRegistered');
    recordAgentOptimizationProbe(host, 'slimShadowsRegistered', 2);
    recordAgentOptimizationProbe(host, 'jobShadowsRegistered', 4);

    suppressToolsChange(host, () => {
      emit();
      emit();
    });
    await flushMicrotask();

    const afterSuppressed = readToolsChangeProbe(service);
    expect(afterSuppressed).toMatchObject({
      activeListeners: 2,
      toolsChangeEvents: 2,
      suppressedEvents: 2,
      batchesScheduled: 0,
      batchesFlushed: 0,
      listenerRuns: 0,
      lastFlushAt: null,
      syncs: {},
      features: { slimShadowsRegistered: 3, jobShadowsRegistered: 4 },
    });

    // 修改返回快照副本不影响内部累计状态
    expect(afterSuppressed).not.toBeNull();
    if (afterSuppressed === null) throw new Error('missing probe snapshot');
    (afterSuppressed.features as Record<string, number>).slimShadowsRegistered = 999;
    expect(readToolsChangeProbe(service)?.features.slimShadowsRegistered).toBe(3);

    emit();
    emit();
    await flushMicrotask();
    expect(readToolsChangeProbe(service)).toMatchObject({
      toolsChangeEvents: 4,
      suppressedEvents: 2,
      batchesScheduled: 1,
      batchesFlushed: 1,
      listenerRuns: 2,
      maxListenersPerBatch: 2,
      errors: 0,
      syncs: { slimToolSchema: 1, jobBackgroundWait: 1 },
    });

    const afterReset = resetToolsChangeProbe(service);
    expect(afterReset).toMatchObject({
      activeListeners: 2,
      toolsChangeEvents: 0,
      suppressedEvents: 0,
      batchesScheduled: 0,
      batchesFlushed: 0,
      listenerRuns: 0,
      maxListenersPerBatch: 0,
      errors: 0,
      lastFlushAt: null,
      syncs: {},
      features: {},
    });
  });

  it('GET 缺失 agents 或尚未初始化时返回 available:false，有状态时无副作用返回快照', async () => {
    for (const host of [{}, { get: () => null }, { get: () => ({ list: 'not-fn' }) }]) {
      const response = await handleAgentOptimizationProbeRequest(makeProbeRequest('GET'), host, {});
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, available: false, probe: null });
    }

    const { host, requestHost, emit } = makeProbeHost();
    const uninitialized = await handleAgentOptimizationProbeRequest(
      makeProbeRequest('GET'),
      requestHost,
      {},
    );
    expect(await uninitialized.json()).toEqual({ ok: true, available: false, probe: null });

    subscribeToolsChange(host, () => undefined, 'slimToolSchema');
    recordAgentOptimizationProbe(host, 'slimShadowsRegistered', 2);
    emit();
    await flushMicrotask();

    const first = await (
      await handleAgentOptimizationProbeRequest(makeProbeRequest('GET'), requestHost, {})
    ).json();
    const second = await (
      await handleAgentOptimizationProbeRequest(makeProbeRequest('GET'), requestHost, {})
    ).json();
    expect(first).toEqual(second);
    expect(first).toMatchObject({
      ok: true,
      available: true,
      probe: {
        activeListeners: 1,
        toolsChangeEvents: 1,
        batchesScheduled: 1,
        batchesFlushed: 1,
        listenerRuns: 1,
        syncs: { slimToolSchema: 1 },
        features: { slimShadowsRegistered: 2 },
      },
    });
  });

  it('POST reset 清零协调计数并保留订阅，未初始化时返回 available:false', async () => {
    const emptyHost = makeProbeHost();
    const emptyReset = await handleAgentOptimizationProbeRequest(
      makeProbeRequest('POST', { action: 'reset' }),
      emptyHost.requestHost,
      PROBE_ENV,
    );
    expect(emptyReset.status).toBe(200);
    expect(await emptyReset.json()).toEqual({ ok: true, available: false, probe: null });

    const { host, requestHost, emit } = makeProbeHost();
    subscribeToolsChange(host, () => undefined, 'slimToolSchema');
    emit();
    await flushMicrotask();

    const resetResponse = await handleAgentOptimizationProbeRequest(
      makeProbeRequest('POST', { action: 'reset' }),
      requestHost,
      PROBE_ENV,
    );
    expect(resetResponse.status).toBe(200);
    expect(await resetResponse.json()).toMatchObject({
      ok: true,
      available: true,
      probe: {
        activeListeners: 1,
        toolsChangeEvents: 0,
        batchesFlushed: 0,
        listenerRuns: 0,
        lastFlushAt: null,
        syncs: {},
        features: {},
      },
    });

    emit();
    await flushMicrotask();
    const afterNextEmit = await (
      await handleAgentOptimizationProbeRequest(makeProbeRequest('GET'), requestHost, {})
    ).json();
    expect(afterNextEmit.probe.toolsChangeEvents).toBe(1);
    expect(afterNextEmit.probe.batchesFlushed).toBe(1);
  });
});

describe('探针请求方法、门控与参数校验边界', () => {
  it('拒绝非 GET/POST 方法与未开启环境变量门控的写请求', async () => {
    const { host, requestHost, emit } = makeProbeHost();
    subscribeToolsChange(host, () => undefined, 'slimToolSchema');
    emit();
    await flushMicrotask();

    for (const method of ['PUT', 'DELETE', 'PATCH']) {
      const response = await handleAgentOptimizationProbeRequest(
        makeProbeRequest(method),
        requestHost,
        PROBE_ENV,
      );
      expect(response.status).toBe(405);
      expect((await response.json()).ok).toBe(false);
    }

    const before = await (
      await handleAgentOptimizationProbeRequest(makeProbeRequest('GET'), requestHost, {})
    ).json();
    for (const env of [
      {},
      { DSH_PRACTICAL_TOOLS_PROBE: '' },
      { DSH_PRACTICAL_TOOLS_PROBE: '0' },
      { DSH_PRACTICAL_TOOLS_PROBE: 'true' },
    ]) {
      const response = await handleAgentOptimizationProbeRequest(
        makeProbeRequest('POST', { action: 'reset' }),
        requestHost,
        env as NodeJS.ProcessEnv,
      );
      expect(response.status).toBe(403);
      expect((await response.json()).ok).toBe(false);
    }
    const after = await (
      await handleAgentOptimizationProbeRequest(makeProbeRequest('GET'), requestHost, {})
    ).json();
    expect(after).toEqual(before);
  });

  it('校验 agents 服务可用性、JSON 格式、动作名与 iterations 边界', async () => {
    const missingAgents = await handleAgentOptimizationProbeRequest(
      makeProbeRequest('POST', { action: 'reset' }),
      {},
      PROBE_ENV,
    );
    expect(missingAgents.status).toBe(503);

    const { requestHost } = makeProbeHost();
    const badJson = await handleAgentOptimizationProbeRequest(
      makeProbeRequest('POST', '{bad'),
      requestHost,
      PROBE_ENV,
    );
    expect(badJson.status).toBe(400);

    for (const invalidBody of [
      null,
      [],
      'reset',
      42,
      true,
      {},
      { action: 'unknown' },
      { action: 'stress', iterations: 0 },
      { action: 'stress', iterations: -1 },
      { action: 'stress', iterations: 201 },
      { action: 'stress', iterations: 1.5 },
      { action: 'stress', iterations: '10' },
      { action: 'stress', iterations: null },
      { action: 'stress', iterations: true },
    ]) {
      const response = await handleAgentOptimizationProbeRequest(
        makeProbeRequest('POST', invalidBody),
        requestHost,
        PROBE_ENV,
      );
      expect(response.status).toBe(400);
      expect((await response.json()).ok).toBe(false);
    }
  });

  it('无可用注册目标返回 409，工具注册抛错返回 500 并释放互斥锁', async () => {
    const emptyAgents = makeProbeHost([]);
    const noAgentRes = await handleAgentOptimizationProbeRequest(
      makeProbeRequest('POST', { action: 'stress', iterations: 1 }),
      emptyAgents.requestHost,
      PROBE_ENV,
    );
    expect(noAgentRes.status).toBe(409);

    const incompleteAgents = makeProbeHost([{ id: 'no-tools' }, { id: 'bad', ctx: { tools: {} } }]);
    const noRegisterRes = await handleAgentOptimizationProbeRequest(
      makeProbeRequest('POST', { action: 'stress', iterations: 1 }),
      incompleteAgents.requestHost,
      PROBE_ENV,
    );
    expect(noRegisterRes.status).toBe(409);

    let failCount = 0;
    const throwingHost = makeProbeHost([
      {
        id: 'throwing',
        ctx: {
          tools: {
            register() {
              failCount += 1;
              throw new Error(`boom-${failCount}`);
            },
          },
        },
      },
    ]);
    const firstFail = await handleAgentOptimizationProbeRequest(
      makeProbeRequest('POST', { action: 'stress', iterations: 1 }),
      throwingHost.requestHost,
      PROBE_ENV,
    );
    expect(firstFail.status).toBe(500);
    expect(await firstFail.json()).toMatchObject({ ok: false, error: 'boom-1' });

    // 异常退出后互斥锁已释放，下一次请求进入执行而非返回 409
    const secondFail = await handleAgentOptimizationProbeRequest(
      makeProbeRequest('POST', { action: 'stress', iterations: 1 }),
      throwingHost.requestHost,
      PROBE_ENV,
    );
    expect(secondFail.status).toBe(500);
    expect(await secondFail.json()).toMatchObject({ ok: false, error: 'boom-2' });
  });
});
