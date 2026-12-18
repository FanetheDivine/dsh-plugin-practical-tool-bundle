// 探针路由测试：GET 快照无副作用、环境变量门控、参数校验、并发冲突、重置与真实工具写入压力批次。
import { describe, expect, it } from 'vitest';

import { handleAgentOptimizationProbeRequest } from '../src/agent-optimization/probe.ts';
import { AGENT_OPTIMIZATION_PROBE_PATH } from '../src/rows.ts';
import {
  subscribeToolsChange,
  suppressToolsChange,
  type ToolsChangeEventHost,
} from '../src/tool-change-coordinator.ts';

/** 探针压力测试用 Agent 记录。 */
interface FakeProbeAgent {
  readonly id: string;
  readonly registers: () => number;
  readonly disposals: () => number;
  readonly active: () => string | null;
  readonly ctx: {
    readonly tools: {
      register(definition: { readonly name: string }): () => void;
    };
  };
}

/** 构造带宿主 `tools/change` 同步通知的探针测试宿主。 */
function makeProbeHost(agentCount = 1) {
  const listeners = new Set<(...args: never[]) => unknown>();
  const emit = (): void => {
    for (const listener of [...listeners]) listener();
  };
  const agents: FakeProbeAgent[] = [];
  for (let index = 0; index < agentCount; index += 1) {
    let active: string | null = null;
    let registers = 0;
    let disposals = 0;
    agents.push({
      id: `agent-${index}`,
      registers: () => registers,
      disposals: () => disposals,
      active: () => active,
      ctx: {
        tools: {
          register(definition) {
            if (active !== null) throw new Error(`duplicate ${definition.name}`);
            active = definition.name;
            registers += 1;
            emit();
            return () => {
              if (active !== definition.name) return;
              active = null;
              disposals += 1;
              emit();
            };
          },
        },
      },
    });
  }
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
    get(name: string) {
      return name === 'agents' ? service : undefined;
    },
  };
  return { host, service, agents, emit, requestHost };
}

/** 构造发往探针路由的请求。 */
function probeRequest(method: 'GET' | 'POST', body?: unknown): Request {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { 'content-type': 'application/json' };
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  return new Request(`http://127.0.0.1${AGENT_OPTIMIZATION_PROBE_PATH}`, init);
}

/** 测试用环境变量。 */
const PROBE_ENV = { DSH_PRACTICAL_TOOLS_PROBE: '1' } as NodeJS.ProcessEnv;

/** 等待微任务刷新完成。 */
async function flushMicrotask(): Promise<void> {
  await Promise.resolve();
}

describe('GET 探针快照', () => {
  it('没有 agents 服务时回答 available:false 与 null', async () => {
    const response = await handleAgentOptimizationProbeRequest(probeRequest('GET'), {}, {});
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, available: false, probe: null });
  });

  it('返回协调计数且 GET 不改变快照', async () => {
    const { host, requestHost, emit } = makeProbeHost();
    subscribeToolsChange(host, () => undefined, 'slimToolSchema');
    subscribeToolsChange(host, () => undefined, 'jobBackgroundWait');
    emit();
    await flushMicrotask();

    const before = await (
      await handleAgentOptimizationProbeRequest(probeRequest('GET'), requestHost, {})
    ).json();
    expect(before.ok).toBe(true);
    expect(before.available).toBe(true);
    expect(before.probe.activeListeners).toBe(2);
    expect(before.probe.toolsChangeEvents).toBe(1);
    expect(before.probe.batchesScheduled).toBe(1);
    expect(before.probe.batchesFlushed).toBe(1);
    expect(before.probe.listenerRuns).toBe(2);
    expect(before.probe.maxListenersPerBatch).toBe(2);
    expect(before.probe.syncs).toEqual({ slimToolSchema: 1, jobBackgroundWait: 1 });
    expect(before.probe.errors).toBe(0);
    expect(typeof before.probe.lastFlushAt).toBe('number');

    const after = await (
      await handleAgentOptimizationProbeRequest(probeRequest('GET'), requestHost, {})
    ).json();
    expect(after).toEqual(before);
  });
});

describe('POST 门控与校验', () => {
  it('环境变量未开启时拒绝 reset 与 stress 且不改变探针', async () => {
    const { host, requestHost, emit } = makeProbeHost();
    subscribeToolsChange(host, () => undefined, 'slimToolSchema');
    emit();
    await flushMicrotask();
    const before = await (
      await handleAgentOptimizationProbeRequest(probeRequest('GET'), requestHost, {})
    ).json();
    for (const body of [{ action: 'reset' }, { action: 'stress', iterations: 1 }]) {
      const response = await handleAgentOptimizationProbeRequest(
        probeRequest('POST', body),
        requestHost,
        {},
      );
      expect(response.status).toBe(403);
      expect((await response.json()).ok).toBe(false);
    }
    const after = await (
      await handleAgentOptimizationProbeRequest(probeRequest('GET'), requestHost, {})
    ).json();
    expect(after).toEqual(before);
  });

  it('拒绝非法 JSON、未知动作与非法迭代次数', async () => {
    const { requestHost } = makeProbeHost();
    const invalidJson = await handleAgentOptimizationProbeRequest(
      probeRequest('POST', '{bad'),
      requestHost,
      PROBE_ENV,
    );
    expect(invalidJson.status).toBe(400);
    for (const body of [
      null,
      { action: 'unknown' },
      { action: 'stress', iterations: 0 },
      { action: 'stress', iterations: 201 },
      { action: 'stress', iterations: 1.5 },
      { action: 'stress', iterations: '10' },
    ]) {
      const response = await handleAgentOptimizationProbeRequest(
        probeRequest('POST', body),
        requestHost,
        PROBE_ENV,
      );
      expect(response.status).toBe(400);
    }
  });

  it('没有活跃 Agent 时拒绝压力动作', async () => {
    const { host, requestHost, emit } = makeProbeHost(0);
    subscribeToolsChange(host, () => undefined, 'slimToolSchema');
    emit();
    await flushMicrotask();
    const response = await handleAgentOptimizationProbeRequest(
      probeRequest('POST', { action: 'stress', iterations: 1 }),
      requestHost,
      PROBE_ENV,
    );
    expect(response.status).toBe(409);
    expect((await response.json()).ok).toBe(false);
  });

  it('同一宿主并发压力动作返回 409', async () => {
    const { requestHost } = makeProbeHost();
    const first = handleAgentOptimizationProbeRequest(
      probeRequest('POST', { action: 'stress', iterations: 200 }),
      requestHost,
      PROBE_ENV,
    );
    const second = handleAgentOptimizationProbeRequest(
      probeRequest('POST', { action: 'stress', iterations: 1 }),
      requestHost,
      PROBE_ENV,
    );
    const responses = await Promise.all([first, second]);
    expect(responses.map((response) => response.status)).toEqual([200, 409]);
  });
});

describe('reset 与 stress', () => {
  it('reset 清空计数并保留活跃订阅', async () => {
    const { host, requestHost, emit } = makeProbeHost();
    subscribeToolsChange(host, () => undefined, 'slimToolSchema');
    emit();
    await flushMicrotask();
    const response = await handleAgentOptimizationProbeRequest(
      probeRequest('POST', { action: 'reset' }),
      requestHost,
      PROBE_ENV,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.probe.activeListeners).toBe(1);
    expect(body.probe.toolsChangeEvents).toBe(0);
    expect(body.probe.batchesFlushed).toBe(0);
    expect(body.probe.listenerRuns).toBe(0);
    expect(body.probe.syncs).toEqual({});
    expect(body.probe.features).toEqual({});
    expect(body.probe.lastFlushAt).toBeNull();

    emit();
    await flushMicrotask();
    const next = await (
      await handleAgentOptimizationProbeRequest(probeRequest('GET'), requestHost, {})
    ).json();
    expect(next.probe.toolsChangeEvents).toBe(1);
    expect(next.probe.batchesFlushed).toBe(1);
  });

  it('stress 通过真实 register/dispose 触发单批刷新并清理临时工具', async () => {
    const { host, requestHost, agents, emit } = makeProbeHost(2);
    const calls: string[] = [];
    subscribeToolsChange(host, () => calls.push('slim'), 'slimToolSchema');
    subscribeToolsChange(host, () => calls.push('job'), 'jobBackgroundWait');
    emit();
    await flushMicrotask();
    calls.length = 0;

    await handleAgentOptimizationProbeRequest(
      probeRequest('POST', { action: 'reset' }),
      requestHost,
      PROBE_ENV,
    );
    const response = await handleAgentOptimizationProbeRequest(
      probeRequest('POST', { action: 'stress', iterations: 50 }),
      requestHost,
      PROBE_ENV,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.iterations).toBe(50);
    expect(body.agents).toBe(2);
    expect(body.registered).toBe(100);
    expect(typeof body.durationMs).toBe('number');
    expect(calls).toEqual(['slim', 'job']);
    expect(body.probe.toolsChangeEvents).toBe(200);
    expect(body.probe.suppressedEvents).toBe(0);
    expect(body.probe.batchesScheduled).toBe(1);
    expect(body.probe.batchesFlushed).toBe(1);
    expect(body.probe.listenerRuns).toBe(2);
    expect(body.probe.maxListenersPerBatch).toBe(2);
    expect(body.probe.syncs).toEqual({ slimToolSchema: 1, jobBackgroundWait: 1 });
    expect(body.probe.errors).toBe(0);
    expect(body.probe.flushDurationMaxMs).toBeGreaterThanOrEqual(0);
    expect(body.probe.syncDurationMaxMs).toBeGreaterThanOrEqual(0);
    for (const agent of agents) {
      expect(agent.registers()).toBe(50);
      expect(agent.disposals()).toBe(50);
      expect(agent.active()).toBeNull();
    }
  });

  it('屏蔽区间内的压力写入事件记入 suppressedEvents 而不触发新批次', async () => {
    const { host, requestHost, emit } = makeProbeHost();
    subscribeToolsChange(host, () => undefined, 'slimToolSchema');
    emit();
    await flushMicrotask();
    await handleAgentOptimizationProbeRequest(
      probeRequest('POST', { action: 'reset' }),
      requestHost,
      PROBE_ENV,
    );
    suppressToolsChange(host, () => emit());
    await flushMicrotask();
    const snapshot = await (
      await handleAgentOptimizationProbeRequest(probeRequest('GET'), requestHost, {})
    ).json();
    expect(snapshot.probe.toolsChangeEvents).toBe(1);
    expect(snapshot.probe.suppressedEvents).toBe(1);
    expect(snapshot.probe.batchesScheduled).toBe(0);
    expect(snapshot.probe.batchesFlushed).toBe(0);
  });
});
