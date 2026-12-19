// 「Agent优化」行单元测试：配置规范化、volatile 解包、能力按需装配与共享宿主合批协调。
import { describe, expect, it, vi } from 'vitest';

import {
  applyAgentOptimization,
  Config,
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

/** 构造带 `.get()` 与 `.set()` 的 volatile 配置引用。 */
function makeVolatileRef<T>(initial: T) {
  let value = initial;
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
    },
    [Symbol.for('cosmokit.volatile.write')]: () => undefined,
  };
}

/** 构造同时满足 slim 与 job 能力的最小共享宿主。 */
function makeSharedHost() {
  const ctx = makeCtx();
  const baseTools = new Map<string, FakeTool>();
  const scoped = new Map<object, Map<string, FakeTool>>();
  const liveAgents: Array<{ id: string; ctx: unknown }> = [];
  let registerCount = 0;
  let disposeCount = 0;

  const getTool = (toolName: string, scope?: object): FakeTool | undefined => {
    if (scope !== undefined) {
      const own = scoped.get(scope)?.get(toolName);
      if (own !== undefined) return own;
    }
    return baseTools.get(toolName);
  };

  const makeAgent = (id: string) => {
    const own = new Map<string, FakeTool>();
    const agent = {
      id,
      ctx: {
        ...ctx,
        tools: {
          get: (toolName: string, scope?: object) => getTool(toolName, scope ?? agent),
          registered: (toolName: string, scope?: object) => getTool(toolName, scope ?? agent),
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
    ctx: ctx as unknown as Context & {
      _emit: (type: string, ...args: unknown[]) => void;
      _dispose: () => void;
    },
    baseTools,
    liveAgents,
    makeAgent,
    counts: () => ({ register: registerCount, dispose: disposeCount }),
  };
}

/** 构造带沙箱参数的工具定义。 */
function makeSlimTool(toolName: string, description: string): FakeTool {
  return {
    name: toolName,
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

/** 构造带阻塞等待参数的后台输出工具定义。 */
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

/** 等待当前微任务队列刷新完成。 */
async function flushMicrotask(): Promise<void> {
  await Promise.resolve();
}

describe('resolveAgentOptimizationConfig', () => {
  it('缺省与非记录输入统一回落全部开启且省略 bashPath', () => {
    const expected = {
      slimToolSchema: true,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      changeWorkdir: true,
    };
    for (const raw of [undefined, null, false, 0, 'invalid', []]) {
      const resolved = resolveAgentOptimizationConfig(raw);
      expect(resolved).toEqual(expected);
      expect(Object.hasOwn(resolved, 'bashPath')).toBe(false);
    }
  });

  it('解包 Schemastery Config 生成的 volatile 字段并保留合法 Windows 路径', () => {
    const schemaValue = Config({
      slimToolSchema: false,
      changeWorkdir: false,
      bashPath: 'C:\\Tools\\Git\\bin\\bash.exe',
    });
    expect(resolveAgentOptimizationConfig(schemaValue)).toEqual({
      slimToolSchema: false,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      changeWorkdir: false,
      bashPath: 'C:\\Tools\\Git\\bin\\bash.exe',
    });

    const emptyPathSchema = Config({ bashPath: '   ' });
    const resolvedEmpty = resolveAgentOptimizationConfig(emptyPathSchema);
    expect(Object.hasOwn(resolvedEmpty, 'bashPath')).toBe(false);
  });

  it('解包动态 volatile 引用并在 getter 抛出异常时回落安全值', () => {
    const slimRef = makeVolatileRef(false);
    const bashPathRef = makeVolatileRef('  C:\\Tools\\Git\\bin\\bash.exe  ');
    const raw = {
      slimToolSchema: slimRef,
      jobBackgroundWait: makeVolatileRef(true),
      bashInsteadOfPwsh: {
        get() {
          throw new Error('volatile read failed');
        },
      },
      changeWorkdir: makeVolatileRef(false),
      bashPath: bashPathRef,
    };

    expect(resolveAgentOptimizationConfig(raw)).toEqual({
      slimToolSchema: false,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      changeWorkdir: false,
      bashPath: 'C:\\Tools\\Git\\bin\\bash.exe',
    });

    slimRef.set(true);
    bashPathRef.set('');
    const updated = resolveAgentOptimizationConfig(raw);
    expect(updated.slimToolSchema).toBe(true);
    expect(Object.hasOwn(updated, 'bashPath')).toBe(false);

    const brokenPath = resolveAgentOptimizationConfig({
      bashPath: {
        get() {
          throw new Error('path read failed');
        },
      },
    });
    expect(Object.hasOwn(brokenPath, 'bashPath')).toBe(false);
  });

  it('畸形开关类型回落开启，空白与非字符串 bashPath 视为未设置并裁剪前后空白', () => {
    expect(
      resolveAgentOptimizationConfig({
        slimToolSchema: 'false',
        jobBackgroundWait: 0,
        bashInsteadOfPwsh: null,
        changeWorkdir: {},
        bashPath: '  C:\\Program Files\\Git\\bin\\bash.exe  ',
      }),
    ).toEqual({
      slimToolSchema: true,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      changeWorkdir: true,
      bashPath: 'C:\\Program Files\\Git\\bin\\bash.exe',
    });

    for (const invalidPath of ['', '   ', '\t\n', 123, false, null, {}]) {
      const resolved = resolveAgentOptimizationConfig({
        slimToolSchema: false,
        jobBackgroundWait: false,
        bashInsteadOfPwsh: false,
        changeWorkdir: false,
        bashPath: invalidPath,
      });
      expect(resolved).toEqual({
        slimToolSchema: false,
        jobBackgroundWait: false,
        bashInsteadOfPwsh: false,
        changeWorkdir: false,
      });
      expect(Object.hasOwn(resolved, 'bashPath')).toBe(false);
    }
  });
});

describe('applyAgentOptimization', () => {
  it('按开关组合装配开启的能力并转发规范化后的 bashPath', async () => {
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
        bashPath: '  C:\\Git\\bin\\bash.exe  ',
      },
      features,
    );
    expect(slim).toHaveBeenCalledTimes(1);
    expect(slim).toHaveBeenCalledWith(host);
    expect(job).not.toHaveBeenCalled();
    expect(bash).toHaveBeenCalledTimes(1);
    expect(bash).toHaveBeenCalledWith(host, { bashPath: 'C:\\Git\\bin\\bash.exe' });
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
        bashInsteadOfPwsh: true,
        changeWorkdir: true,
        bashPath: '   ',
      },
      features,
    );
    expect(slim).not.toHaveBeenCalled();
    expect(job).toHaveBeenCalledWith(host);
    expect(bash).toHaveBeenCalledWith(host, undefined);
    expect(workdir).toHaveBeenCalledWith(host);
  });

  it('全部关闭时零装配，缺省配置时装配全部四项能力', async () => {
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

    await applyAgentOptimization(host, undefined, features);
    expect(features.slimToolSchema).toHaveBeenCalledWith(host);
    expect(features.jobBackgroundWait).toHaveBeenCalledWith(host);
    expect(features.bashInsteadOfPwsh).toHaveBeenCalledWith(host, undefined);
    expect(features.changeWorkdir).toHaveBeenCalledWith(host);
  });

  it('等待 bashInsteadOfPwsh 完成后再装配 changeWorkdir，并在前者抛错时中止后续装配', async () => {
    const host = {} as Context;
    const order: string[] = [];
    let resolveBash!: () => void;
    const features = {
      slimToolSchema: () => {
        order.push('slim');
      },
      jobBackgroundWait: () => {
        order.push('job');
      },
      bashInsteadOfPwsh: () =>
        new Promise<void>((resolve) => {
          order.push('bash:start');
          resolveBash = () => {
            order.push('bash:end');
            resolve();
          };
        }),
      changeWorkdir: () => {
        order.push('workdir');
      },
    };

    const pending = applyAgentOptimization(host, undefined, features);
    expect(order).toEqual(['slim', 'job', 'bash:start']);
    resolveBash();
    await pending;
    expect(order).toEqual(['slim', 'job', 'bash:start', 'bash:end', 'workdir']);

    const afterErrorWorkdir = vi.fn();
    await expect(
      applyAgentOptimization(
        host,
        {
          slimToolSchema: false,
          jobBackgroundWait: false,
          bashInsteadOfPwsh: true,
          changeWorkdir: true,
        },
        {
          slimToolSchema: vi.fn(),
          jobBackgroundWait: vi.fn(),
          bashInsteadOfPwsh: async () => {
            throw new Error('bash init failed');
          },
          changeWorkdir: afterErrorWorkdir,
        },
      ),
    ).rejects.toThrow('bash init failed');
    expect(afterErrorWorkdir).not.toHaveBeenCalled();
  });
});

describe('共享宿主 tools/change 合批与生命周期协同', () => {
  it('批量事件合批为每项能力一次同步，影子自写入不再唤醒新批次', async () => {
    const host = makeSharedHost();
    host.baseTools.set('bash', makeSlimTool('bash', 'Original bash'));
    host.baseTools.set('job_output', makeJobOutputTool('Original job output'));
    const agent = host.makeAgent('agent-1');
    host.liveAgents.push(agent);

    applySlimToolSchema(host.ctx);
    applyJobBackgroundWait(host.ctx);
    const initial = host.counts();
    expect(initial).toEqual({ register: 2, dispose: 0 });

    host.baseTools.set('bash', makeSlimTool('bash', 'Updated bash'));
    host.baseTools.set('job_output', makeJobOutputTool('Updated job output'));
    for (let index = 0; index < 12; index += 1) {
      host.ctx._emit('tools/change');
    }
    expect(host.counts()).toEqual(initial);

    await flushMicrotask();
    expect(host.counts()).toEqual({
      register: initial.register + 2,
      dispose: initial.dispose + 2,
    });

    await flushMicrotask();
    expect(host.counts()).toEqual({
      register: initial.register + 2,
      dispose: initial.dispose + 2,
    });

    const agentTools = (
      agent.ctx as {
        tools: {
          get(toolName: string): FakeTool | undefined;
          registered(toolName: string): FakeTool | undefined;
        };
      }
    ).tools;
    const bashShadow = agentTools.get('bash');
    expect(bashShadow).toBeDefined();
    if (bashShadow === undefined) throw new Error('missing bash shadow');
    expect(bashShadow.description).toBe('Updated bash');
    const bashProps = bashShadow.parameters.properties as Record<string, unknown>;
    expect(bashProps.sandbox_permissions).toBeUndefined();
    expect(bashProps.justification).toBeUndefined();

    const jobShadow = agentTools.registered('job_output');
    expect(jobShadow).toBeDefined();
    if (jobShadow === undefined) throw new Error('missing job_output shadow');
    const jobProps = jobShadow.parameters.properties as Record<string, unknown>;
    expect(jobProps.wait).toBeUndefined();
    expect(jobProps.timeout_ms).toBeUndefined();

    const probe = readToolsChangeProbe((host.ctx as unknown as { agents: object }).agents);
    expect(probe?.activeListeners).toBe(2);
    expect(probe?.errors).toBe(0);
    expect(probe?.suppressedEvents).toBeGreaterThan(0);
    expect(probe?.syncs.slimToolSchema).toBe(1);
    expect(probe?.syncs.jobBackgroundWait).toBe(1);
  });

  it('卸载后待执行微任务不再写入影子，交错新建会话与热更新最终一致', async () => {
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
      const tools = (agent.ctx as { tools: { get(toolName: string): FakeTool | undefined } }).tools;
      expect(tools.get('bash')?.description).toBe('Updated bash');
    }

    host.baseTools.set('bash', makeSlimTool('bash', 'After dispose'));
    host.ctx._emit('tools/change');
    host.ctx._dispose();
    const countsAfterDispose = host.counts();
    await flushMicrotask();
    expect(host.counts()).toEqual(countsAfterDispose);
  });
});
