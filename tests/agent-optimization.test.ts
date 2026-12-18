// 合并「Agent优化」行测试：共享宿主事件合批、配置解析与能力装配。
import { describe, expect, it, vi } from 'vitest';

import {
  apply,
  applyAgentOptimization,
  Config,
  inject,
  name,
  resolveAgentOptimizationConfig,
} from '../src/agent-optimization.ts';
import { apply as applyJobBackgroundWait } from '../src/job-background-wait/index.ts';
import { apply as applySlimToolSchema } from '../src/slim-tool-schema/index.ts';
import { readToolsChangeProbe } from '../src/tool-change-coordinator.ts';
import type { Context } from '../src/types.ts';
import { makeCtx } from './helpers.ts';

/** 带工具定义的最小结构。 */
interface FakeTool {
  readonly name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute?: (args: unknown) => unknown;
}

/** 构造同时满足 slim 与 job 能力的共享宿主模拟。 */
function makeSharedHost() {
  const ctx = makeCtx();
  const baseTools = new Map<string, FakeTool>();
  const scoped = new Map<object, Map<string, FakeTool>>();
  const liveAgents: Array<{ id: string; ctx: unknown }> = [];
  let registerCount = 0;
  let disposeCount = 0;

  const getTool = (name: string, scope?: object): FakeTool | undefined => {
    if (scope !== undefined) {
      const own = scoped.get(scope)?.get(name);
      if (own !== undefined) return own;
    }
    return baseTools.get(name);
  };

  const makeAgent = (id: string) => {
    const own = new Map<string, FakeTool>();
    const agent = {
      id,
      ctx: {
        ...ctx,
        tools: {
          get: (name: string, scope?: object) => getTool(name, scope ?? agent),
          registered: (name: string, scope?: object) => getTool(name, scope ?? agent),
          register: (definition: FakeTool) => {
            if (own.has(definition.name)) {
              throw new Error(`duplicate ${definition.name}`);
            }
            own.set(definition.name, definition);
            registerCount += 1;
            ctx._emit('tools/change');
            return () => {
              if (own.get(definition.name) === definition) {
                own.delete(definition.name);
                disposeCount += 1;
                ctx._emit('tools/change');
              }
            };
          },
        },
      },
    };
    scoped.set(agent, own);
    return agent;
  };

  Object.assign(ctx as unknown as Record<string, unknown>, {
    tools: {
      get: getTool,
      registered: getTool,
      register: () => () => undefined,
    },
    agents: { list: () => [...liveAgents] },
    get(service: string) {
      if (service === 'agentPresets') {
        return {
          inspectCompositions: () => [{ modules: [{ moduleName: '@deepseek-ai/dsh-tool-bash' }] }],
        };
      }
      return undefined;
    },
  });

  return {
    ctx: ctx as unknown as Context,
    baseTools,
    liveAgents,
    makeAgent,
    counts: () => ({ register: registerCount, dispose: disposeCount }),
  };
}

/** 造一个带沙箱参数的目标工具。 */
function makeSlimTool(name: string, description: string): FakeTool {
  return {
    name,
    description,
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        sandbox_permissions: { type: 'string' },
        justification: { type: 'string' },
      },
      required: ['command'],
    },
  };
}

/** 造一个带阻塞等待参数的后台输出工具。 */
function makeJobOutputTool(description: string): FakeTool {
  return {
    name: 'job_output',
    description,
    parameters: {
      type: 'object',
      properties: {
        job_id: { type: 'string' },
        wait: { type: 'boolean' },
        timeout_ms: { type: 'number' },
      },
      required: ['job_id'],
    },
    execute: () => ({ ok: true }),
  };
}

/** 等待微任务刷新完成。 */
async function flushMicrotask(): Promise<void> {
  await Promise.resolve();
}

describe('共享宿主 tools/change 合批与自写入屏蔽', () => {
  it('批量事件只触发每项能力一次同步，影子写入不再唤醒任何能力', async () => {
    const host = makeSharedHost();
    host.baseTools.set('bash', makeSlimTool('bash', 'Original bash'));
    host.baseTools.set('job_output', makeJobOutputTool('Original job output'));
    const agent = host.makeAgent('agent-1');
    host.liveAgents.push(agent);

    applySlimToolSchema(host.ctx);
    applyJobBackgroundWait(host.ctx);
    const initial = host.counts();
    expect(initial).toEqual({ register: 2, dispose: 0 });

    // 底层定义热更新后同一轮同步发出多次外部事件
    host.baseTools.set('bash', makeSlimTool('bash', 'Updated bash'));
    host.baseTools.set('job_output', makeJobOutputTool('Updated job output'));
    for (let index = 0; index < 12; index += 1) {
      host.ctx._emit('tools/change');
    }
    // 刷新前不执行同步
    expect(host.counts()).toEqual(initial);

    await flushMicrotask();
    // 每项能力各释放一次旧影子并注册一次新影子；跨能力写入事件被忽略
    expect(host.counts()).toEqual({
      register: initial.register + 2,
      dispose: initial.dispose + 2,
    });

    await flushMicrotask();
    expect(host.counts()).toEqual({
      register: initial.register + 2,
      dispose: initial.dispose + 2,
    });

    const bash = host.baseTools.get('bash');
    expect(bash?.description).toBe('Updated bash');
    const bashShadow = (
      agent.ctx as { tools: { get(name: string): FakeTool | undefined } }
    ).tools.get('bash');
    expect(bashShadow?.description).toBe('Updated bash');
    const bashProps = bashShadow?.parameters.properties as Record<string, unknown>;
    expect(bashProps.sandbox_permissions).toBeUndefined();
    expect(bashProps.justification).toBeUndefined();

    const jobShadow = (
      agent.ctx as { tools: { registered(name: string): FakeTool | undefined } }
    ).tools.registered('job_output');
    expect(jobShadow?.description).not.toBe('Updated job output');
    const jobProps = jobShadow?.parameters.properties as Record<string, unknown>;
    expect(jobProps.wait).toBeUndefined();
    expect(jobProps.timeout_ms).toBeUndefined();

    const probe = readToolsChangeProbe((host.ctx as unknown as { agents: object }).agents);
    expect(probe?.activeListeners).toBe(2);
    expect(probe?.errors).toBe(0);
    expect(probe?.suppressedEvents).toBeGreaterThan(0);
    expect(probe?.syncs.slimToolSchema).toBeGreaterThanOrEqual(1);
    expect(probe?.syncs.jobBackgroundWait).toBeGreaterThanOrEqual(1);
    expect(probe?.features.slimShadowsRegistered).toBeGreaterThan(0);
    expect(probe?.features.jobShadowsRegistered).toBeGreaterThan(0);
  });

  it('外部事件批次结束后再次发生真实变更仍能刷新影子', async () => {
    const host = makeSharedHost();
    host.baseTools.set('bash', makeSlimTool('bash', 'First bash'));
    host.baseTools.set('job_output', makeJobOutputTool('First job'));
    const agent = host.makeAgent('agent-2');
    host.liveAgents.push(agent);

    applySlimToolSchema(host.ctx);
    applyJobBackgroundWait(host.ctx);
    const baseline = host.counts();

    host.baseTools.set('bash', makeSlimTool('bash', 'Second bash'));
    host.ctx._emit('tools/change');
    await flushMicrotask();

    const shadow = (agent.ctx as { tools: { get(name: string): FakeTool | undefined } }).tools.get(
      'bash',
    );
    expect(shadow?.description).toBe('Second bash');
    // 事件没有携带受影响能力信息，两个能力各同步一次
    expect(host.counts()).toEqual({
      register: baseline.register + 2,
      dispose: baseline.dispose + 2,
    });
  });
});

describe('Agent优化行配置与装配', () => {
  it('行名、依赖与配置 schema 默认值固定', () => {
    expect(name).toBe('agent-optimization');
    expect(inject).toEqual(['tools', 'agents', 'systemPrompt']);
    expect(resolveAgentOptimizationConfig(Config({}))).toEqual({
      slimToolSchema: true,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      changeWorkdir: true,
    });
    const resolved = Config({ bashPath: 'C:ToolsGit\bin\bash.exe' });
    expect(resolveAgentOptimizationConfig(resolved)).toMatchObject({
      bashPath: 'C:ToolsGit\bin\bash.exe',
    });
    for (const field of [
      'slimToolSchema',
      'jobBackgroundWait',
      'bashInsteadOfPwsh',
      'changeWorkdir',
      'bashPath',
    ]) {
      expect(typeof (resolved as Record<string, unknown>)[field]).toBe('object');
      expect(typeof (resolved as Record<string, { get?: unknown }>)[field]?.get).toBe('function');
    }
  });

  it('规范化配置对缺省与非法开关回落开启，空白路径视为未设置', () => {
    expect(resolveAgentOptimizationConfig(undefined)).toEqual({
      slimToolSchema: true,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      changeWorkdir: true,
    });
    expect(
      resolveAgentOptimizationConfig({
        slimToolSchema: false,
        jobBackgroundWait: false,
        bashInsteadOfPwsh: false,
        changeWorkdir: false,
        bashPath: '   ',
      }),
    ).toEqual({
      slimToolSchema: false,
      jobBackgroundWait: false,
      bashInsteadOfPwsh: false,
      changeWorkdir: false,
    });
    const volatileRef = <T>(initial: T) => {
      let value = initial;
      return {
        get: () => value,
        set: (next: T) => {
          value = next;
        },
        [Symbol.for('cosmokit.volatile.write')]: () => undefined,
      };
    };
    expect(
      resolveAgentOptimizationConfig({
        slimToolSchema: volatileRef(false),
        jobBackgroundWait: volatileRef(true),
        bashInsteadOfPwsh: volatileRef(true),
        changeWorkdir: volatileRef(false),
        bashPath: volatileRef(''),
      }),
    ).toEqual({
      slimToolSchema: false,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      changeWorkdir: false,
    });
    expect(
      resolveAgentOptimizationConfig({
        slimToolSchema: 'no',
        bashPath: '  C:Program FilesGit\bin\bash.exe  ',
      }),
    ).toEqual({
      slimToolSchema: true,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      changeWorkdir: true,
      bashPath: 'C:Program FilesGit\bin\bash.exe',
    });
  });

  it('仅装配开启的能力并按配置转发 bashPath', async () => {
    const host = {} as Context;
    const slim = vi.fn();
    const job = vi.fn();
    const bash = vi.fn(async () => undefined);
    const workdir = vi.fn();
    const features = {
      slimToolSchema: slim,
      jobBackgroundWait: job,
      bashInsteadOfPwsh: bash,
      changeWorkdir: workdir,
    };

    await applyAgentOptimization(
      host,
      {
        slimToolSchema: true,
        jobBackgroundWait: false,
        bashInsteadOfPwsh: true,
        changeWorkdir: false,
        bashPath: 'C:Git\bin\bash.exe',
      },
      features,
    );
    expect(slim).toHaveBeenCalledWith(host);
    expect(job).not.toHaveBeenCalled();
    expect(bash).toHaveBeenCalledWith(host, { bashPath: 'C:Git\bin\bash.exe' });
    expect(workdir).not.toHaveBeenCalled();

    slim.mockClear();
    job.mockClear();
    bash.mockClear();
    workdir.mockClear();
    await applyAgentOptimization(
      host,
      {
        slimToolSchema: false,
        jobBackgroundWait: true,
        bashInsteadOfPwsh: false,
        changeWorkdir: true,
      },
      features,
    );
    expect(slim).not.toHaveBeenCalled();
    expect(job).toHaveBeenCalledWith(host);
    expect(bash).not.toHaveBeenCalled();
    expect(workdir).toHaveBeenCalledWith(host);
  });

  it('关闭全部选项时不装配任何能力', async () => {
    const host = {} as Context;
    const features = {
      slimToolSchema: vi.fn(),
      jobBackgroundWait: vi.fn(),
      bashInsteadOfPwsh: vi.fn(async () => undefined),
      changeWorkdir: vi.fn(),
    };
    await applyAgentOptimization(
      host,
      {
        slimToolSchema: false,
        jobBackgroundWait: false,
        bashInsteadOfPwsh: false,
        changeWorkdir: false,
      },
      features,
    );
    expect(features.slimToolSchema).not.toHaveBeenCalled();
    expect(features.jobBackgroundWait).not.toHaveBeenCalled();
    expect(features.bashInsteadOfPwsh).not.toHaveBeenCalled();
    expect(features.changeWorkdir).not.toHaveBeenCalled();
    expect(typeof apply).toBe('function');
  });
});

describe('配置选项生命周期与交错事件', () => {
  it('关闭选项不装配对应能力，重新开启后对已有与新建会话生效，卸载释放全部状态', async () => {
    const host = makeSharedHost();
    host.baseTools.set('bash', makeSlimTool('bash', 'Bash tool'));
    host.baseTools.set('job_output', makeJobOutputTool('Job tool'));
    const existing = host.makeAgent('existing');
    const late = host.makeAgent('late');
    host.liveAgents.push(existing);

    const bash = vi.fn(async () => undefined);
    const features = {
      slimToolSchema: applySlimToolSchema,
      jobBackgroundWait: applyJobBackgroundWait,
      bashInsteadOfPwsh: bash,
      changeWorkdir: vi.fn(),
    };
    const toolsOf = (agent: { ctx: unknown }) =>
      (
        agent.ctx as {
          tools: {
            get(name: string): FakeTool | undefined;
            registered(name: string): FakeTool | undefined;
          };
        }
      ).tools;

    const slimOnly = {
      slimToolSchema: applySlimToolSchema,
      jobBackgroundWait: vi.fn(),
      bashInsteadOfPwsh: vi.fn(async () => undefined),
      changeWorkdir: vi.fn(),
    };
    await applyAgentOptimization(
      host.ctx,
      {
        slimToolSchema: true,
        jobBackgroundWait: false,
        bashInsteadOfPwsh: false,
        changeWorkdir: false,
      },
      slimOnly,
    );
    expect(toolsOf(existing).get('bash')?.description).toBe('Bash tool');
    expect(toolsOf(existing).registered('job_output')?.description).toBe('Job tool');
    expect(slimOnly.jobBackgroundWait).not.toHaveBeenCalled();
    expect(slimOnly.bashInsteadOfPwsh).not.toHaveBeenCalled();
    (host.ctx as unknown as { _dispose(): void })._dispose();
    expect(toolsOf(existing).get('bash')?.description).toBe('Bash tool');
    expect(host.counts()).toEqual({ register: 1, dispose: 1 });

    // 重新开启时对已有与随后创建的会话生效
    await applyAgentOptimization(
      host.ctx,
      {
        slimToolSchema: false,
        jobBackgroundWait: true,
        bashInsteadOfPwsh: false,
        changeWorkdir: false,
      },
      { ...features, slimToolSchema: vi.fn() },
    );
    expect(toolsOf(existing).registered('job_output')?.description).not.toBe('Job tool');
    host.liveAgents.push(late);
    host.ctx._emit('agent/created', { agent: late });
    expect(toolsOf(late).registered('job_output')?.description).not.toBe('Job tool');
    (host.ctx as unknown as { _dispose(): void })._dispose();
    expect(toolsOf(existing).registered('job_output')?.description).toBe('Job tool');
    expect(toolsOf(late).registered('job_output')?.description).toBe('Job tool');
  });

  it('待执行的 tools/change 刷新在卸载后不再写入影子', async () => {
    const host = makeSharedHost();
    host.baseTools.set('bash', makeSlimTool('bash', 'Bash tool'));
    host.baseTools.set('job_output', makeJobOutputTool('Job tool'));
    const agent = host.makeAgent('agent-3');
    host.liveAgents.push(agent);

    applySlimToolSchema(host.ctx);
    applyJobBackgroundWait(host.ctx);
    host.ctx._emit('tools/change');
    (host.ctx as unknown as { _dispose(): void })._dispose();
    const afterDispose = host.counts();
    await flushMicrotask();
    expect(host.counts()).toEqual(afterDispose);
    const tools = (
      agent.ctx as {
        tools: {
          get(name: string): FakeTool | undefined;
          registered(name: string): FakeTool | undefined;
        };
      }
    ).tools;
    expect(tools.get('bash')?.description).toBe('Bash tool');
    expect(tools.registered('job_output')?.description).toBe('Job tool');
  });

  it('agent/created 与待执行 tools/change 交错时两个会话最终状态一致', async () => {
    const host = makeSharedHost();
    host.baseTools.set('bash', makeSlimTool('bash', 'Initial bash'));
    host.baseTools.set('job_output', makeJobOutputTool('Initial job'));
    const first = host.makeAgent('first');
    const second = host.makeAgent('second');
    host.liveAgents.push(first);
    applySlimToolSchema(host.ctx);
    applyJobBackgroundWait(host.ctx);

    host.baseTools.set('bash', makeSlimTool('bash', 'Updated bash'));
    host.ctx._emit('tools/change');
    host.liveAgents.push(second);
    host.ctx._emit('agent/created', { agent: second });
    await flushMicrotask();

    for (const agent of [first, second]) {
      const tools = (agent.ctx as { tools: { get(name: string): FakeTool | undefined } }).tools;
      expect(tools.get('bash')?.description).toBe('Updated bash');
    }
  });
});

describe('volatile 配置热切换', () => {
  it('loader/volatile-update 只重建发生变化的能力并释放关闭的能力', async () => {
    const ref = <T>(initial: T) => {
      let value = initial;
      return {
        get: () => value,
        set: (next: T) => {
          value = next;
        },
        [Symbol.for('cosmokit.volatile.write')]: () => undefined,
      };
    };
    const config = {
      slimToolSchema: ref(true),
      jobBackgroundWait: ref(true),
      bashInsteadOfPwsh: ref(true),
      changeWorkdir: ref(true),
      bashPath: ref<string | undefined>(undefined),
    };
    const eventListeners = new Map<string, Set<(...args: never[]) => unknown>>();
    const rootEffects: Array<() => unknown> = [];
    const activeFeatures: string[] = [];
    const mountLog: string[] = [];
    const ctx = {
      agents: {},
      logger: { warn: vi.fn() },
      effect(fn: () => unknown) {
        const disposer = fn();
        if (typeof disposer === 'function') rootEffects.push(disposer as () => unknown);
      },
      on(event: string, listener: (...args: never[]) => unknown) {
        const set = eventListeners.get(event) ?? new Set();
        set.add(listener);
        eventListeners.set(event, set);
        return () => {
          set.delete(listener);
        };
      },
      plugin(plugin: { name?: string; apply?: (scope: unknown) => unknown }) {
        const effects: Array<() => unknown> = [];
        let disposed = false;
        const child = {
          logger: { warn: vi.fn() },
          effect(fn: () => unknown) {
            const disposer = fn();
            if (typeof disposer === 'function') effects.push(disposer as () => unknown);
          },
          on() {
            return () => undefined;
          },
        };
        const applyResult = plugin.apply?.(child);
        const fiber = {
          await: () => Promise.resolve(applyResult).then(() => fiber),
          dispose: async () => {
            if (disposed) return;
            disposed = true;
            for (const disposer of effects.splice(0).reverse()) await disposer();
            const key = plugin.name ?? 'unknown';
            const index = activeFeatures.indexOf(key);
            if (index >= 0) activeFeatures.splice(index, 1);
          },
        };
        const key = plugin.name ?? 'unknown';
        mountLog.push(key);
        activeFeatures.push(key);
        return fiber;
      },
    };
    const disposed: string[] = [];
    const calls: Array<{ key: string; host: unknown; bashPath?: string }> = [];
    const makeFeature =
      (key: string) =>
      (scope: unknown, bash?: { bashPath?: string }): void | Promise<void> => {
        calls.push({
          key,
          host: scope,
          ...(bash !== undefined ? { bashPath: bash.bashPath } : {}),
        });
        const child = scope as { effect: (fn: () => () => void) => void };
        child.effect(() => () => {
          disposed.push(key);
        });
        return key === 'bash' ? Promise.resolve() : undefined;
      };
    const features = {
      slimToolSchema: makeFeature('slim'),
      jobBackgroundWait: makeFeature('job'),
      bashInsteadOfPwsh: makeFeature('bash') as never,
      changeWorkdir: makeFeature('workdir'),
    };

    await apply(ctx as unknown as Context, config, features);
    expect(activeFeatures.sort()).toEqual([
      'agent-optimization/bashInsteadOfPwsh',
      'agent-optimization/changeWorkdir',
      'agent-optimization/jobBackgroundWait',
      'agent-optimization/slimToolSchema',
    ]);
    expect(calls.map((call) => call.key)).toEqual(['slim', 'job', 'bash', 'workdir']);

    config.slimToolSchema.set(false);
    for (const listener of eventListeners.get('loader/volatile-update') ?? []) listener();
    await vi.waitFor(() => expect(disposed).toEqual(['slim']));
    expect(activeFeatures.sort()).toEqual([
      'agent-optimization/bashInsteadOfPwsh',
      'agent-optimization/changeWorkdir',
      'agent-optimization/jobBackgroundWait',
    ]);
    expect(mountLog.filter((name) => name === 'agent-optimization/slimToolSchema')).toHaveLength(1);

    config.slimToolSchema.set(true);
    for (const listener of eventListeners.get('loader/volatile-update') ?? []) listener();
    await vi.waitFor(() => expect(activeFeatures).toHaveLength(4));
    expect(mountLog.filter((name) => name === 'agent-optimization/slimToolSchema')).toHaveLength(2);
    expect(disposed).toEqual(['slim']);

    config.bashPath.set('D:\\Git\\bin\\bash.exe');
    for (const listener of eventListeners.get('loader/volatile-update') ?? []) listener();
    await vi.waitFor(() => expect(disposed).toEqual(['slim', 'bash']));
    expect(calls.at(-1)).toMatchObject({ key: 'bash', bashPath: 'D:\\Git\\bin\\bash.exe' });

    config.jobBackgroundWait.set(false);
    for (const listener of eventListeners.get('loader/volatile-update') ?? []) listener();
    await vi.waitFor(() => expect(disposed).toEqual(['slim', 'bash', 'job']));
    expect(activeFeatures.sort()).toEqual([
      'agent-optimization/bashInsteadOfPwsh',
      'agent-optimization/changeWorkdir',
      'agent-optimization/slimToolSchema',
    ]);

    config.changeWorkdir.set(false);
    for (const listener of eventListeners.get('loader/volatile-update') ?? []) listener();
    await vi.waitFor(() => expect(disposed).toEqual(['slim', 'bash', 'job', 'workdir']));
    expect(activeFeatures.sort()).toEqual([
      'agent-optimization/bashInsteadOfPwsh',
      'agent-optimization/slimToolSchema',
    ]);

    for (const disposer of rootEffects.splice(0).reverse()) await disposer();
    expect(disposed.slice(4).sort()).toEqual(['bash', 'slim']);
    expect(activeFeatures).toEqual([]);
  });
});
