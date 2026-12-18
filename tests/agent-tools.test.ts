// 合并「优化Agent工具」行测试：共享宿主事件合批、配置解析与能力装配。
import { describe, expect, it, vi } from 'vitest';

import {
  apply,
  applyAgentTools,
  Config,
  inject,
  name,
  resolveAgentToolsConfig,
} from '../src/agent-tools.ts';
import { apply as applyJobBackgroundWait } from '../src/job-background-wait/index.ts';
import { apply as applySlimToolSchema } from '../src/slim-tool-schema/index.ts';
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

describe('优化Agent工具行配置与装配', () => {
  it('行名、依赖与配置 schema 默认值固定', () => {
    expect(name).toBe('agent-tools');
    expect(inject).toEqual(['tools', 'agents', 'systemPrompt']);
    expect(Config({})).toEqual({
      slimToolSchema: true,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
    });
    expect(Config({ bashPath: 'C:ToolsGit\bin\bash.exe' })).toMatchObject({
      bashPath: 'C:ToolsGit\bin\bash.exe',
    });
  });

  it('规范化配置对缺省与非法开关回落开启，空白路径视为未设置', () => {
    expect(resolveAgentToolsConfig(undefined)).toEqual({
      slimToolSchema: true,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
    });
    expect(
      resolveAgentToolsConfig({
        slimToolSchema: false,
        jobBackgroundWait: false,
        bashInsteadOfPwsh: false,
        bashPath: '   ',
      }),
    ).toEqual({ slimToolSchema: false, jobBackgroundWait: false, bashInsteadOfPwsh: false });
    expect(
      resolveAgentToolsConfig({
        slimToolSchema: 'no',
        bashPath: '  C:Program FilesGit\bin\bash.exe  ',
      }),
    ).toEqual({
      slimToolSchema: true,
      jobBackgroundWait: true,
      bashInsteadOfPwsh: true,
      bashPath: 'C:Program FilesGit\bin\bash.exe',
    });
  });

  it('仅装配开启的能力并按配置转发 bashPath', async () => {
    const host = {} as Context;
    const slim = vi.fn();
    const job = vi.fn();
    const bash = vi.fn(async () => undefined);
    const features = { slimToolSchema: slim, jobBackgroundWait: job, bashInsteadOfPwsh: bash };

    await applyAgentTools(
      host,
      {
        slimToolSchema: true,
        jobBackgroundWait: false,
        bashInsteadOfPwsh: true,
        bashPath: 'C:Git\bin\bash.exe',
      },
      features,
    );
    expect(slim).toHaveBeenCalledWith(host);
    expect(job).not.toHaveBeenCalled();
    expect(bash).toHaveBeenCalledWith(host, { bashPath: 'C:Git\bin\bash.exe' });

    slim.mockClear();
    job.mockClear();
    bash.mockClear();
    await applyAgentTools(
      host,
      { slimToolSchema: false, jobBackgroundWait: true, bashInsteadOfPwsh: false },
      features,
    );
    expect(slim).not.toHaveBeenCalled();
    expect(job).toHaveBeenCalledWith(host);
    expect(bash).not.toHaveBeenCalled();
  });

  it('关闭全部选项时不装配任何能力', async () => {
    const host = {} as Context;
    const features = {
      slimToolSchema: vi.fn(),
      jobBackgroundWait: vi.fn(),
      bashInsteadOfPwsh: vi.fn(async () => undefined),
    };
    await applyAgentTools(
      host,
      { slimToolSchema: false, jobBackgroundWait: false, bashInsteadOfPwsh: false },
      features,
    );
    expect(features.slimToolSchema).not.toHaveBeenCalled();
    expect(features.jobBackgroundWait).not.toHaveBeenCalled();
    expect(features.bashInsteadOfPwsh).not.toHaveBeenCalled();
    expect(typeof apply).toBe('function');
  });
});
