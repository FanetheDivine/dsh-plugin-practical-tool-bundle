// 后台任务等待行测试：提示词瀑布替换、job_output 影子裁剪与描述改写、原生与 PTC 覆盖、参数剥离及停用回退。
import { describe, expect, it, vi } from 'vitest';
import type {
  AssembleContextLike,
  AssembledSectionLike,
  AssembleListener,
  JobAgentLike,
  JobToolDefinitionLike,
  PromptPresentationLike,
} from '../src/job-background-wait/index.ts';
import {
  apply,
  declaresSdkTool,
  inject,
  name,
  PTC_SDK_SECTION,
  resolveJobOutput,
  slimJobOutputDefinition,
  stripWaitArgs,
  stripWaitParameters,
} from '../src/job-background-wait/index.ts';
import {
  HOST_SECTION_NAME,
  JOB_OUTPUT_DESCRIPTION,
  JOB_OUTPUT_TOOL_NAME,
  JOB_WAIT_RULE,
  REMOVED_JOB_OUTPUT_PARAMETERS,
} from '../src/job-background-wait/rule.ts';
import type { Context } from '../src/types.ts';
import { makeCtx } from './helpers.ts';

/** 宿主自带的后台任务提示独有短语，断言替换后不再出现。 */
const HOST_WORDING = 'set wait: true only when you are genuinely blocked on it';

/** 宿主自带的 `job_output` 原始描述。 */
const HOST_JOB_OUTPUT_DESCRIPTION =
  'Read a background job: output since the previous read for stream jobs, or the result of a finished final-output job.';

/** 一次装配的段落样板：工具说明在前，后台任务段居中，产品段在后。 */
function makeAssembly(): PromptPresentationLike {
  const sections: AssembledSectionLike[] = [
    { name: 'tool:bash', text: 'Run commands.' },
    {
      name: HOST_SECTION_NAME,
      text: `Track every background job id you start. Before giving a final answer, collect every still-relevant job with job_output (${HOST_WORDING}).`,
    },
    { name: 'product:shortcuts', text: 'Use the sidebar.' },
  ];
  return {
    sections,
    contexts: [{ name: 'runtime:cwd', text: 'Working directory: /repo' }],
    variables: { model: 'mock-model' },
  };
}

/** 构造宿主原始 `job_output` 工具定义。 */
function makeJobOutputTool(overrides: Partial<JobToolDefinitionLike> = {}) {
  const execute = vi.fn(async (args: unknown, exec?: unknown) => ({ args, exec, ok: true }));
  const presentCall = vi.fn((args: unknown) => ({ card: 'generic', args }));
  const finalizeContent = vi.fn(() => [{ type: 'text', text: 'bounded' }]);
  const output = { schema: { type: 'object' }, render: vi.fn(() => []) };
  const tool: JobToolDefinitionLike = {
    name: JOB_OUTPUT_TOOL_NAME,
    description: HOST_JOB_OUTPUT_DESCRIPTION,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        job_id: {
          type: 'string',
          description: 'Job id returned by the tool that started the background work.',
        },
        wait: {
          type: 'boolean',
          description: 'Block until the job finishes or the timeout expires.',
        },
        timeout_ms: {
          type: 'number',
          description: 'Max wait in milliseconds with wait: true.',
        },
      },
      required: ['job_id'],
    },
    output,
    execute,
    presentCall,
    finalizeContent,
    ...overrides,
  };
  return { tool, execute, presentCall, finalizeContent, output };
}

/** 构造只声明指定工具名的模型步。 */
function makeToolStep(toolNames: readonly string[]) {
  return { declarations: toolNames.map((toolName) => ({ name: toolName })) };
}

/** 在公共模拟 ctx 上安装可卸载的提示词监听与工具/Agent 作用域注册表。 */
function makeHost() {
  const ctx = makeCtx();
  const listeners: AssembleListener[] = [];
  const baseTools = new Map<string, JobToolDefinitionLike>();
  const scopedTools = new Map<JobAgentLike, Map<string, JobToolDefinitionLike>>();
  const ptcAgents = new WeakSet<JobAgentLike>();
  const hiddenAgents = new WeakSet<JobAgentLike>();
  const liveAgents: JobAgentLike[] = [];

  const registeredTool = (toolName: string, scope?: object): JobToolDefinitionLike | undefined => {
    if (scope !== undefined) {
      const agent = scope as JobAgentLike;
      const own = scopedTools.get(agent)?.get(toolName);
      if (own !== undefined) return own;
      if (hiddenAgents.has(agent)) return undefined;
    }
    return baseTools.get(toolName);
  };

  const getTool = (toolName: string, scope?: object): JobToolDefinitionLike | undefined => {
    if (scope !== undefined && ptcAgents.has(scope as JobAgentLike)) {
      return toolName === 'run_code' ? baseTools.get(toolName) : undefined;
    }
    return registeredTool(toolName, scope);
  };

  const originalOn = ctx.on.bind(ctx);
  Object.assign(ctx as unknown as Record<string, unknown>, {
    on(event: string, listener: (...args: unknown[]) => unknown) {
      if (event === 'system-prompt/assemble') {
        const assembleListener = listener as AssembleListener;
        listeners.push(assembleListener);
        return () => {
          const index = listeners.indexOf(assembleListener);
          if (index >= 0) listeners.splice(index, 1);
          return true;
        };
      }
      originalOn(event, listener);
      return () => {
        const list = ctx._onCallbacks.get(event);
        if (list) {
          const index = list.indexOf(listener);
          if (index >= 0) list.splice(index, 1);
        }
        return true;
      };
    },
    tools: {
      registered: registeredTool,
      get: getTool,
      register: (def: JobToolDefinitionLike) => {
        baseTools.set(def.name, def);
        return () => {
          if (baseTools.get(def.name) === def) baseTools.delete(def.name);
        };
      },
    },
    agents: {
      list: () => [...liveAgents],
    },
  });

  const makeAgent = (
    id: string,
    options: { ptc?: boolean; hideJobTools?: boolean; preRegistered?: JobToolDefinitionLike } = {},
  ): JobAgentLike => {
    const ownMap = new Map<string, JobToolDefinitionLike>();
    if (options.preRegistered !== undefined) {
      ownMap.set(options.preRegistered.name, options.preRegistered);
    }
    const agent: JobAgentLike = {
      id,
      ctx: {
        ...ctx,
        tools: {
          registered: (toolName: string, scope?: object) =>
            registeredTool(toolName, scope ?? agent),
          get: (toolName: string, scope?: object) => getTool(toolName, scope ?? agent),
          register: (def: JobToolDefinitionLike) => {
            if (ownMap.has(def.name)) throw new Error(`duplicate ${def.name}`);
            ownMap.set(def.name, def);
            ctx._emit('tools/change');
            return () => {
              if (ownMap.get(def.name) === def) {
                ownMap.delete(def.name);
                ctx._emit('tools/change');
              }
            };
          },
        },
      } as unknown as JobAgentLike['ctx'],
    };
    scopedTools.set(agent, ownMap);
    if (options.ptc) ptcAgents.add(agent);
    if (options.hideJobTools) hiddenAgents.add(agent);
    return agent;
  };

  return {
    ctx: ctx as unknown as Context,
    mock: ctx,
    listeners,
    baseTools,
    scopedTools,
    liveAgents,
    makeAgent,
    registeredTool,
    getTool,
    dispose: () => (ctx as unknown as { _dispose: () => void })._dispose(),
  };
}

/** 以单层瀑布调用已注册的监听。 */
async function runWaterfall(
  listeners: readonly AssembleListener[],
  assembly: PromptPresentationLike,
  context: AssembleContextLike,
): Promise<PromptPresentationLike> {
  const dispatch = async (index: number): Promise<PromptPresentationLike> =>
    index >= listeners.length
      ? assembly
      : listeners[index](assembly, context, () => dispatch(index + 1));
  return dispatch(0);
}

/** 装配时带指定模型步声明。 */
function withToolStep(toolNames: readonly string[], scope = 'agent-1'): AssembleContextLike {
  return { scope, toolStep: makeToolStep(toolNames) };
}

describe('job-background-wait', () => {
  it('插件名与依赖固定', () => {
    expect(name).toBe('job-background-wait');
    expect(inject).toEqual(['systemPrompt', 'tools', 'agents']);
  });

  it('规则文案与 job_output 常量与定稿一致', () => {
    expect(JOB_OUTPUT_TOOL_NAME).toBe('job_output');
    expect(REMOVED_JOB_OUTPUT_PARAMETERS).toEqual(['wait', 'timeout_ms']);
    expect(JOB_OUTPUT_DESCRIPTION).toBe(
      'Read a background job: latest output since the previous read for stream jobs, or the result of a finished job.',
    );
    expect(JOB_WAIT_RULE).toBe(`## Background jobs

- When the next step depends on a slow command, start it in the background and end the turn.
- When you need to resume after a delay, run \`sleep\` in the background and end the turn.
- Track every background job id you start. You are notified in-session when a job finishes — do not poll, sleep in the foreground, or fetch its result early.
- Keep working on independent steps, and do not duplicate a running job's work.
- Before giving a final answer, collect every still-relevant job with \`job_output\` once notified, and \`job_kill\` jobs that stopped mattering.`);
  });

  it('注册一段瀑布监听', () => {
    const host = makeHost();
    apply(host.ctx);
    expect(host.listeners).toHaveLength(1);
  });

  it('可见后台任务工具时把宿主段换成等待规则', async () => {
    const host = makeHost();
    apply(host.ctx);
    const assembly = makeAssembly();
    const result = await runWaterfall(host.listeners, assembly, withToolStep(['job_output']));
    const replaced = result.sections.find((section) => section.name === HOST_SECTION_NAME);
    expect(replaced?.text).toBe(JOB_WAIT_RULE);
  });

  it('段落数量与顺序保持不变', async () => {
    const host = makeHost();
    apply(host.ctx);
    const assembly = makeAssembly();
    const result = await runWaterfall(host.listeners, assembly, withToolStep(['job_output']));
    expect(result.sections.map((section) => section.name)).toEqual([
      'tool:bash',
      HOST_SECTION_NAME,
      'product:shortcuts',
    ]);
  });

  it('按会话可见工具生效，不依赖预设标识', async () => {
    const host = makeHost();
    apply(host.ctx);
    const assembly = makeAssembly();
    for (const scope of ['standard', 'ptc', 'lite', 'custom-executor-preset', 'task-session']) {
      const result = await runWaterfall(
        host.listeners,
        assembly,
        withToolStep(['job_list'], scope),
      );
      const replaced = result.sections.find((section) => section.name === HOST_SECTION_NAME);
      expect(replaced?.text).toBe(JOB_WAIT_RULE);
      expect(result.sections.some((section) => section.text.includes(HOST_WORDING))).toBe(false);
    }
  });
});

describe('job-background-wait 单一说法', () => {
  it('会话里后台任务段恰好一段，宿主原文不再出现', async () => {
    const host = makeHost();
    apply(host.ctx);
    const result = await runWaterfall(host.listeners, makeAssembly(), withToolStep(['job_output']));
    const jobSections = result.sections.filter((section) => section.name === HOST_SECTION_NAME);
    expect(jobSections).toHaveLength(1);
    expect(result.sections.some((section) => section.text.includes(HOST_WORDING))).toBe(false);
  });

  it('只可见列表与取消工具时同样注入', async () => {
    const host = makeHost();
    apply(host.ctx);
    const result = await runWaterfall(
      host.listeners,
      makeAssembly(),
      withToolStep(['job_list', 'job_kill']),
    );
    const replaced = result.sections.find((section) => section.name === HOST_SECTION_NAME);
    expect(replaced?.text).toBe(JOB_WAIT_RULE);
  });

  it('不可见任何后台任务工具时不注入', async () => {
    const host = makeHost();
    apply(host.ctx);
    const assembly = makeAssembly();
    const result = await runWaterfall(host.listeners, assembly, withToolStep(['bash', 'read']));
    expect(result).toBe(assembly);
  });

  it('装配不带 toolStep 时保持宿主原文', async () => {
    const host = makeHost();
    apply(host.ctx);
    const assembly = makeAssembly();
    const result = await runWaterfall(host.listeners, assembly, { scope: 'agent-1' });
    expect(result).toBe(assembly);
    expect(result.sections[1].text).toContain(HOST_WORDING);
  });

  it('toolStep 声明里包含任一 job 工具即替换', async () => {
    const host = makeHost();
    apply(host.ctx);
    const result = await runWaterfall(
      host.listeners,
      makeAssembly(),
      withToolStep(['bash', 'job_kill', 'read']),
    );
    expect(result.sections.find((section) => section.name === HOST_SECTION_NAME)?.text).toBe(
      JOB_WAIT_RULE,
    );
  });

  it('toolStep 声明为空数组时保持宿主原文', async () => {
    const host = makeHost();
    apply(host.ctx);
    const assembly = makeAssembly();
    const result = await runWaterfall(host.listeners, assembly, withToolStep([]));
    expect(result).toBe(assembly);
    expect(result.sections[1].text).toContain(HOST_WORDING);
  });

  it('没有宿主段时不新增段落', async () => {
    const host = makeHost();
    apply(host.ctx);
    const assembly: PromptPresentationLike = {
      sections: [{ name: 'persona', text: 'You are a helpful assistant.' }],
      contexts: [],
      variables: {},
    };
    const result = await runWaterfall(host.listeners, assembly, withToolStep(['job_output']));
    expect(result).toBe(assembly);
    expect(result.sections).toHaveLength(1);
  });
});

describe('job-background-wait PTC SDK 绑定', () => {
  /** 在段落样板中加入 PTC SDK 段。 */
  function makePtcAssembly(sdkText: string): PromptPresentationLike {
    const assembly = makeAssembly();
    return {
      ...assembly,
      sections: [...assembly.sections, { name: PTC_SDK_SECTION, text: sdkText }],
    };
  }

  it('只声明 run_code 时按 SDK 段里的顶层工具声明识别并替换', async () => {
    const host = makeHost();
    apply(host.ctx);
    const sdk = [
      'declare const tools: {',
      '  /** Read a background job. */',
      '  job_output: {',
      '    job_id: string;',
      '  };',
      '};',
    ].join('\n');
    const result = await runWaterfall(
      host.listeners,
      makePtcAssembly(sdk),
      withToolStep(['run_code']),
    );
    expect(result.sections.find((section) => section.name === HOST_SECTION_NAME)?.text).toBe(
      JOB_WAIT_RULE,
    );
  });

  it('SDK 段只在注释里提到 job_output 时不替换', async () => {
    const host = makeHost();
    apply(host.ctx);
    const sdk = [
      'declare const tools: {',
      '  /** Collect with job_output and stop with job_kill. */',
      '  bash: { command: string };',
      '};',
    ].join('\n');
    const assembly = makePtcAssembly(sdk);
    const result = await runWaterfall(host.listeners, assembly, withToolStep(['run_code']));
    expect(result).toBe(assembly);
  });

  it('SDK 段没有 job 工具声明时不替换', async () => {
    const host = makeHost();
    apply(host.ctx);
    const assembly = makePtcAssembly('declare const tools: {\n  read: { path: string };\n};');
    const result = await runWaterfall(host.listeners, assembly, withToolStep(['run_code']));
    expect(result).toBe(assembly);
  });

  it('SDK 工具声明识别只匹配顶层属性行与新版 tools:sdk 签名行', () => {
    const legacy =
      'declare const tools: {\n  job_kill: {\n    job_id: string;\n    job_output: string;\n  };\n};';
    expect(declaresSdkTool(legacy, 'job_kill')).toBe(true);
    expect(declaresSdkTool(legacy, 'job_output')).toBe(false);

    const v04Sdk = [
      'Available `run_code` tool `job_output`:',
      '',
      'Read a background job; stop with job_kill.',
      '```ts',
      'tools.job_output: (args: {',
      '  job_id: string;',
      '}) => Promise<string>',
      '```',
    ].join('\n');
    expect(declaresSdkTool(v04Sdk, 'job_output')).toBe(true);
    expect(declaresSdkTool(v04Sdk, 'job_kill')).toBe(false);
  });
});

describe('job_output 纯变换', () => {
  it('移除 properties 与 required 中的 wait 和 timeout_ms，且不修改原对象', () => {
    const original = {
      type: 'object',
      properties: {
        job_id: { type: 'string' },
        wait: { type: 'boolean' },
        timeout_ms: { type: 'number' },
      },
      required: ['job_id', 'wait'],
    };
    const next = stripWaitParameters(original);
    expect(next).not.toBe(original);
    expect(Object.keys(next.properties as Record<string, unknown>)).toEqual(['job_id']);
    expect(next.required).toEqual(['job_id']);
    expect(Object.keys(original.properties)).toEqual(['job_id', 'wait', 'timeout_ms']);
    expect(original.required).toEqual(['job_id', 'wait']);
  });

  it('不含 wait 和 timeout_ms 时返回原引用', () => {
    const original = {
      type: 'object',
      properties: { job_id: { type: 'string' } },
      required: ['job_id'],
    };
    expect(stripWaitParameters(original)).toBe(original);
  });

  it('stripWaitArgs 仅在含等待参数时浅拷贝剥离，其余原样返回', () => {
    const clean = { job_id: 'j1' };
    expect(stripWaitArgs(clean)).toBe(clean);
    expect(stripWaitArgs('raw')).toBe('raw');
    const dirty = { job_id: 'j1', wait: true, timeout_ms: 5000 };
    expect(stripWaitArgs(dirty)).toEqual({ job_id: 'j1' });
    expect(dirty).toEqual({ job_id: 'j1', wait: true, timeout_ms: 5000 });
  });

  it('slimJobOutputDefinition 仅处理 job_output 并保留宿主运行时成员', async () => {
    const other: JobToolDefinitionLike = {
      name: 'job_list',
      description: 'List jobs.',
      parameters: { type: 'object', properties: {} },
    };
    expect(slimJobOutputDefinition(other)).toBeUndefined();

    const { tool, execute, presentCall, finalizeContent, output } = makeJobOutputTool();
    const slimmed = slimJobOutputDefinition(tool);
    expect(slimmed).toBeDefined();
    expect(slimmed?.description).toBe(JOB_OUTPUT_DESCRIPTION);
    expect(Object.keys(slimmed?.parameters.properties as Record<string, unknown>)).toEqual([
      'job_id',
    ]);
    expect(slimmed?.output).toBe(output);
    expect(slimmed?.finalizeContent).toBe(finalizeContent);

    const execCtx = { agent: { id: 'a1' } };
    await slimmed?.execute?.({ job_id: 'j1', wait: true, timeout_ms: 5000 }, execCtx);
    expect(execute).toHaveBeenCalledWith({ job_id: 'j1' }, execCtx);

    slimmed?.presentCall?.({ job_id: 'j1', wait: true, timeout_ms: 5000 });
    expect(presentCall).toHaveBeenCalledWith({ job_id: 'j1' });
  });
});

describe('job_output 作用域影子同步（原生与 PTC）', () => {
  it('原生与 PTC 预设均同步覆盖 job_output Schema、描述与执行包装', async () => {
    const host = makeHost();
    const { tool, execute } = makeJobOutputTool();
    host.baseTools.set(JOB_OUTPUT_TOOL_NAME, tool);

    const nativeAgent = host.makeAgent('native-1');
    const ptcAgent = host.makeAgent('ptc-1', { ptc: true });
    const minimalAgent = host.makeAgent('minimal-1', { hideJobTools: true });
    host.liveAgents.push(nativeAgent, ptcAgent, minimalAgent);

    // 确认 PTC 模式下 tools.get 拿不到 job_output，但 registered 能拿到
    expect(host.getTool(JOB_OUTPUT_TOOL_NAME, ptcAgent)).toBeUndefined();
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, ptcAgent)).toBe(tool);

    apply(host.ctx);

    for (const agent of [nativeAgent, ptcAgent]) {
      const resolved = host.registeredTool(JOB_OUTPUT_TOOL_NAME, agent);
      expect(resolved).toBeDefined();
      expect(resolved).not.toBe(tool);
      expect(resolved?.description).toBe(JOB_OUTPUT_DESCRIPTION);
      expect(Object.keys(resolved?.parameters.properties as Record<string, unknown>)).toEqual([
        'job_id',
      ]);
      await resolved?.execute?.(
        { job_id: 'j-42', wait: true, timeout_ms: 10000 },
        { id: agent.id },
      );
    }
    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute).toHaveBeenNthCalledWith(1, { job_id: 'j-42' }, { id: 'native-1' });
    expect(execute).toHaveBeenNthCalledWith(2, { job_id: 'j-42' }, { id: 'ptc-1' });

    // 不可见 job_output 的会话不注册影子
    expect(host.scopedTools.get(minimalAgent)?.has(JOB_OUTPUT_TOOL_NAME)).toBe(false);
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, minimalAgent)).toBeUndefined();
  });

  it('tools.getRegistration 存在时优先调用它，缺失时再回退 registered 与 get', () => {
    const { tool } = makeJobOutputTool();
    const agent = { id: 'a', ctx: {} } as unknown as JobAgentLike;
    const getRegistration = vi.fn(() => tool);
    const registered = vi.fn(() => undefined);
    const get = vi.fn(() => undefined);
    expect(
      resolveJobOutput({ getRegistration, registered, get, register: () => () => {} }, agent),
    ).toBe(tool);
    expect(getRegistration).toHaveBeenCalledWith(JOB_OUTPUT_TOOL_NAME, agent);
    expect(registered).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();

    const fallback = resolveJobOutput({ get: vi.fn(() => tool), register: () => () => {} }, agent);
    expect(fallback).toBe(tool);
  });

  it('新会话创建、工具变更重同步与销毁释放正常工作且不重复套娃', async () => {
    const host = makeHost();
    const first = makeJobOutputTool();
    host.baseTools.set(JOB_OUTPUT_TOOL_NAME, first.tool);
    apply(host.ctx);

    const lateAgent = host.makeAgent('late-1');
    host.liveAgents.push(lateAgent);
    host.mock._emit('agent/created', { agent: lateAgent });

    const shadow1 = host.registeredTool(JOB_OUTPUT_TOOL_NAME, lateAgent);
    expect(shadow1?.description).toBe(JOB_OUTPUT_DESCRIPTION);

    // 底层工具热替换并触发 tools/change，先释放旧影子再重读新底层定义
    const second = makeJobOutputTool();
    host.baseTools.set(JOB_OUTPUT_TOOL_NAME, second.tool);
    host.mock._emit('tools/change');
    await Promise.resolve();

    const shadow2 = host.registeredTool(JOB_OUTPUT_TOOL_NAME, lateAgent);
    expect(shadow2).not.toBe(shadow1);
    await shadow2?.execute?.({ job_id: 'j-new', wait: true }, undefined);
    expect(first.execute).not.toHaveBeenCalled();
    expect(second.execute).toHaveBeenCalledTimes(1);
    expect(second.execute).toHaveBeenCalledWith({ job_id: 'j-new' }, undefined);

    // 会话销毁释放其影子
    host.mock._emit('agent/disposed', { agent: lateAgent });
    expect(host.scopedTools.get(lateAgent)?.has(JOB_OUTPUT_TOOL_NAME)).toBe(false);
  });

  it('会话作用域已存在同名私有工具时跳过注册而不抛错', () => {
    const host = makeHost();
    const { tool } = makeJobOutputTool();
    host.baseTools.set(JOB_OUTPUT_TOOL_NAME, tool);
    const customTool: JobToolDefinitionLike = {
      name: JOB_OUTPUT_TOOL_NAME,
      description: 'Custom scoped job_output',
      parameters: { type: 'object', properties: { job_id: { type: 'string' } } },
    };
    const agent = host.makeAgent('custom-1', { preRegistered: customTool });
    host.liveAgents.push(agent);

    expect(() => apply(host.ctx)).not.toThrow();
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, agent)).toBe(customTool);
  });
});

describe('job-background-wait 停用回退', () => {
  it('停用后释放提示词监听与全部 job_output 影子，回到宿主原样', async () => {
    const host = makeHost();
    const { tool } = makeJobOutputTool();
    host.baseTools.set(JOB_OUTPUT_TOOL_NAME, tool);
    const nativeAgent = host.makeAgent('native-1');
    const ptcAgent = host.makeAgent('ptc-1', { ptc: true });
    host.liveAgents.push(nativeAgent, ptcAgent);

    apply(host.ctx);
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, nativeAgent)?.description).toBe(
      JOB_OUTPUT_DESCRIPTION,
    );
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, ptcAgent)?.description).toBe(
      JOB_OUTPUT_DESCRIPTION,
    );

    host.dispose();
    expect(host.listeners).toHaveLength(0);
    const assembly = makeAssembly();
    const result = await runWaterfall(host.listeners, assembly, withToolStep(['job_output']));
    expect(result).toBe(assembly);
    expect(result.sections[1].text).toContain(HOST_WORDING);

    // 原生与 PTC 的 job_output 均恢复为宿主原始定义
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, nativeAgent)).toBe(tool);
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, ptcAgent)).toBe(tool);
  });

  it('重新启用后提示词与 job_output 影子同步恢复', async () => {
    const host = makeHost();
    const { tool } = makeJobOutputTool();
    host.baseTools.set(JOB_OUTPUT_TOOL_NAME, tool);
    const agent = host.makeAgent('native-1');
    host.liveAgents.push(agent);

    apply(host.ctx);
    host.dispose();
    apply(host.ctx);

    expect(host.listeners).toHaveLength(1);
    const result = await runWaterfall(host.listeners, makeAssembly(), withToolStep(['job_output']));
    expect(result.sections.find((section) => section.name === HOST_SECTION_NAME)?.text).toBe(
      JOB_WAIT_RULE,
    );
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, agent)?.description).toBe(
      JOB_OUTPUT_DESCRIPTION,
    );
  });
});

describe('job-background-wait 副作用边界', () => {
  it('不改写动态上下文与变量，也不在全局层注册工具', async () => {
    const host = makeHost();
    apply(host.ctx);
    const assembly = makeAssembly();
    const result = await runWaterfall(host.listeners, assembly, withToolStep(['job_output']));
    expect(result.contexts).toBe(assembly.contexts);
    expect(result.variables).toBe(assembly.variables);
    expect(host.mock._registeredTools).toHaveLength(0);
  });

  it('同一装配重复经过结果一致', async () => {
    const host = makeHost();
    apply(host.ctx);
    const context = withToolStep(['job_output']);
    const once = await runWaterfall(host.listeners, makeAssembly(), context);
    const twice = await runWaterfall(host.listeners, once, context);
    expect(twice).toEqual(once);
  });
});
