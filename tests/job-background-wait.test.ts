// 后台任务等待行测试：提示词替换与 SDK 识别边界、job_output 参数与入参剥离变换、原生/PTC 影子同步与停用回退。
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
  hasJobTools,
  PTC_SDK_SECTION,
  replaceJobRule,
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
} from '../src/job-background-wait/rule.ts';
import type { Context } from '../src/types.ts';
import { makeCtx } from './helpers.ts';

/** 宿主自带的后台任务提示片段，用于验证替换生效与回退恢复。 */
const HOST_WORDING = 'set wait: true only when you are genuinely blocked on it';

/** 一次装配的段落样板：工具说明在前，后台任务段居中，产品段在后。 */
function makeAssembly(
  jobText = `Track every background job id you start (${HOST_WORDING}).`,
  extraSections: readonly AssembledSectionLike[] = [],
): PromptPresentationLike {
  return {
    sections: [
      { name: 'tool:bash', text: 'Run commands.' },
      { name: HOST_SECTION_NAME, text: jobText, interpolate: false },
      { name: 'product:shortcuts', text: 'Use the sidebar.' },
      ...extraSections,
    ],
    contexts: [{ name: 'runtime:cwd', text: 'Working directory: /repo' }],
    variables: { model: 'mock-model' },
  };
}

/** 构造只声明指定工具名的装配上下文。 */
function withToolStep(toolNames: readonly string[], scope = 'agent-1'): AssembleContextLike {
  return {
    scope,
    toolStep: { declarations: toolNames.map((toolName) => ({ name: toolName })) },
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
    description: 'Host original job_output description.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        job_id: { type: 'string' },
        wait: { type: 'boolean' },
        timeout_ms: { type: 'number' },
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

/** 在公共模拟 ctx 上安装最小提示词监听与工具/Agent 作用域注册表。 */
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
      return originalOn(event, listener);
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

  const runWaterfall = async (
    assembly: PromptPresentationLike,
    context: AssembleContextLike,
  ): Promise<PromptPresentationLike> => {
    const dispatch = async (index: number): Promise<PromptPresentationLike> =>
      index >= listeners.length
        ? assembly
        : listeners[index](assembly, context, () => dispatch(index + 1));
    return dispatch(0);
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
    runWaterfall,
    dispose: () => ctx._dispose(),
  };
}

describe('提示词替换与后台工具可见性纯函数', () => {
  it('declaresSdkTool 仅匹配两格缩进的顶层属性声明（含可选与空格变体）', () => {
    const sdk = [
      'declare const tools: {',
      '  /** Collect with job_output and stop with job_kill. */',
      '  job_kill: {',
      '    job_id: string;',
      '    job_output: string;',
      '  };',
      '  job_list?: { all?: boolean };',
      '\t\tjob_output : { job_id: string };',
      '  job_output_extra: {};',
      ' job_single_indent: {};',
      '};',
    ].join('\n');

    expect(declaresSdkTool(sdk, 'job_kill')).toBe(true);
    expect(declaresSdkTool(sdk, 'job_list')).toBe(true);
    expect(declaresSdkTool(sdk, 'job_output')).toBe(true);
    expect(declaresSdkTool(sdk, 'job_single_indent')).toBe(false);

    // 嵌套属性与注释中的工具名不应误匹配
    const nestedOnly = [
      'declare const tools: {',
      '  /** Call job_output later. */',
      '  bash: {',
      '    job_output: string;',
      '  };',
      '};',
    ].join('\n');
    expect(declaresSdkTool(nestedOnly, 'job_output')).toBe(false);
    expect(declaresSdkTool('', 'job_output')).toBe(false);
    expect(declaresSdkTool('  tool.name: {};', 'tool.name')).toBe(true);
    expect(declaresSdkTool('  toolXname: {};', 'tool.name')).toBe(false);
  });

  it('hasJobTools 识别原生声明与 PTC SDK 绑定，并拒绝缺失 toolStep 或无关工具', () => {
    expect(hasJobTools({ scope: 'agent-1' })).toBe(false);
    expect(hasJobTools(withToolStep([]))).toBe(false);
    expect(hasJobTools(withToolStep(['bash', 'read']))).toBe(false);

    for (const toolName of ['job_output', 'job_list', 'job_kill']) {
      expect(hasJobTools(withToolStep(['bash', toolName]))).toBe(true);
    }

    const ptcWithJob = makeAssembly(undefined, [
      {
        name: PTC_SDK_SECTION,
        text: 'declare const tools: {\n  job_output: { job_id: string };\n};',
      },
    ]);
    expect(hasJobTools(withToolStep(['run_code']), ptcWithJob)).toBe(true);
    // 缺少 toolStep 时即使存在 tools:sdk 也不视为可见
    expect(hasJobTools({ scope: 'ptc' }, ptcWithJob)).toBe(false);

    const ptcCommentOnly = makeAssembly(undefined, [
      {
        name: PTC_SDK_SECTION,
        text: 'declare const tools: {\n  /** use job_output */\n  bash: { command: string };\n};',
      },
    ]);
    expect(hasJobTools(withToolStep(['run_code']), ptcCommentOnly)).toBe(false);
  });

  it('replaceJobRule 替换原规则多种变体并保持段落顺序、元数据与不可变性', () => {
    const variants = [
      `Track every background job id you start (${HOST_WORDING}).`,
      '',
      'Custom host jobs guidance.',
      JOB_WAIT_RULE,
    ];

    for (const originalText of variants) {
      const assembly = makeAssembly(originalText);
      const result = replaceJobRule(assembly, withToolStep(['job_list'], 'any-preset'));
      expect(result).not.toBe(assembly);
      expect(result.sections.map((section) => section.name)).toEqual([
        'tool:bash',
        HOST_SECTION_NAME,
        'product:shortcuts',
      ]);
      const replaced = result.sections[1];
      expect(replaced).toEqual({
        name: HOST_SECTION_NAME,
        text: JOB_WAIT_RULE,
        interpolate: false,
      });
      expect(result.sections.some((section) => section.text.includes(HOST_WORDING))).toBe(false);
      // 保留上下文、变量引用，且不原地修改原装配
      expect(result.contexts).toBe(assembly.contexts);
      expect(result.variables).toBe(assembly.variables);
      expect(assembly.sections[1].text).toBe(originalText);

      // 重复调用保持幂等
      expect(replaceJobRule(result, withToolStep(['job_list']))).toEqual(result);
    }
  });

  it('replaceJobRule 在缺少宿主段、无后台工具或空段落时原样返回原引用', () => {
    const noHostSection: PromptPresentationLike = {
      sections: [{ name: 'persona', text: 'You are a helpful assistant.' }],
      contexts: [],
      variables: {},
    };
    expect(replaceJobRule(noHostSection, withToolStep(['job_output']))).toBe(noHostSection);

    const emptySections: PromptPresentationLike = {
      sections: [],
      contexts: [],
      variables: {},
    };
    expect(replaceJobRule(emptySections, withToolStep(['job_output']))).toBe(emptySections);

    const assembly = makeAssembly();
    expect(replaceJobRule(assembly, withToolStep(['bash', 'read']))).toBe(assembly);
    expect(replaceJobRule(assembly, withToolStep([]))).toBe(assembly);
    expect(replaceJobRule(assembly, { scope: 'agent-1' })).toBe(assembly);
  });

  it('replaceJobRule 在 PTC 仅声明 run_code 且 SDK 段绑定后台工具时生效', () => {
    const sdkAssembly = makeAssembly(undefined, [
      {
        name: PTC_SDK_SECTION,
        text: 'declare const tools: {\n  job_kill: { job_id: string };\n};',
      },
    ]);
    const result = replaceJobRule(sdkAssembly, withToolStep(['run_code'], 'ptc'));
    expect(result.sections.find((section) => section.name === HOST_SECTION_NAME)?.text).toBe(
      JOB_WAIT_RULE,
    );
    expect(result.sections.find((section) => section.name === PTC_SDK_SECTION)).toEqual(
      sdkAssembly.sections[3],
    );
  });
});

describe('job_output 参数与定义纯变换', () => {
  it('stripWaitParameters 移除 properties 与 required 中的 wait/timeout_ms 且不修改原对象', () => {
    const nested = {
      type: 'object',
      properties: { wait: { type: 'boolean' }, timeout_ms: { type: 'number' } },
    };
    const original: Record<string, unknown> = {
      type: 'object',
      properties: {
        job_id: { type: 'string' },
        options: nested,
        wait: { type: 'boolean' },
        timeout_ms: { type: 'number' },
      },
      required: ['job_id', 'wait', 'timeout_ms'],
    };

    const next = stripWaitParameters(original);
    expect(next).not.toBe(original);
    const props = next.properties as Record<string, unknown>;
    expect(Object.keys(props)).toEqual(['job_id', 'options']);
    expect(props.options).toBe(nested);
    expect(next.required).toEqual(['job_id']);
    // 原对象未被修改
    expect(Object.keys(original.properties as Record<string, unknown>)).toEqual([
      'job_id',
      'options',
      'wait',
      'timeout_ms',
    ]);
    expect(original.required).toEqual(['job_id', 'wait', 'timeout_ms']);
    // 幂等
    expect(stripWaitParameters(next)).toBe(next);
  });

  it('stripWaitParameters 处理单字段、仅 required 命中、非字符串项与空/非法 schema', () => {
    const onlyTimeout = {
      type: 'object',
      properties: { job_id: { type: 'string' }, timeout_ms: { type: 'number' } },
    };
    expect(
      Object.keys(stripWaitParameters(onlyTimeout).properties as Record<string, unknown>),
    ).toEqual(['job_id']);

    const requiredOnly = {
      type: 'object',
      properties: { job_id: { type: 'string' } },
      required: ['wait', 99, 'timeout_ms'],
    };
    const strippedReq = stripWaitParameters(requiredOnly);
    expect(strippedReq.properties).toBe(requiredOnly.properties);
    expect(strippedReq.required).toEqual([99]);

    const unchangedCases: Record<string, unknown>[] = [
      {},
      { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] },
      { type: 'object', properties: null, required: 'bad' },
      { type: 'object', properties: ['wait'], required: null },
    ];
    for (const schema of unchangedCases) {
      expect(stripWaitParameters(schema)).toBe(schema);
    }
  });

  it('stripWaitArgs 仅在含等待键时浅拷贝剥离，保留假值其他键并原样返回非对象输入', () => {
    const clean = { job_id: 'j1', tail: 0 };
    expect(stripWaitArgs(clean)).toBe(clean);
    for (const nonRecord of ['raw', 42, null, undefined, ['wait']]) {
      expect(stripWaitArgs(nonRecord)).toBe(nonRecord);
    }

    const dirty = { job_id: 'j1', wait: false, timeout_ms: 0, extra: '' };
    expect(stripWaitArgs(dirty)).toEqual({ job_id: 'j1', extra: '' });
    expect(dirty).toEqual({ job_id: 'j1', wait: false, timeout_ms: 0, extra: '' });

    const undefinedWait = { job_id: 'j2', wait: undefined };
    const cleaned = stripWaitArgs(undefinedWait) as Record<string, unknown>;
    expect(cleaned).toEqual({ job_id: 'j2' });
    expect(Object.hasOwn(cleaned, 'wait')).toBe(false);
  });

  it('slimJobOutputDefinition 仅处理 job_output，保留宿主成员并包装 execute/presentCall', async () => {
    expect(
      slimJobOutputDefinition({
        name: 'job_list',
        description: 'List jobs.',
        parameters: { type: 'object', properties: {} },
      }),
    ).toBeUndefined();

    const { tool, execute, presentCall, finalizeContent, output } = makeJobOutputTool();
    const slimmed = slimJobOutputDefinition(tool);
    expect(slimmed).toBeDefined();
    expect(slimmed?.description).toBe(JOB_OUTPUT_DESCRIPTION);
    expect(slimmed?.description).not.toBe(tool.description);
    expect(Object.keys(slimmed?.parameters.properties as Record<string, unknown>)).toEqual([
      'job_id',
    ]);
    expect(slimmed?.output).toBe(output);
    expect(slimmed?.finalizeContent).toBe(finalizeContent);

    const execCtx = { agent: { id: 'a1' } };
    const res = await slimmed?.execute?.({ job_id: 'j1', wait: true, timeout_ms: 5000 }, execCtx);
    expect(execute).toHaveBeenCalledWith({ job_id: 'j1' }, execCtx);
    expect(res).toEqual({ args: { job_id: 'j1' }, exec: execCtx, ok: true });

    slimmed?.presentCall?.({ job_id: 'j1', wait: true, timeout_ms: 5000 });
    expect(presentCall).toHaveBeenCalledWith({ job_id: 'j1' });

    // 原定义不含 execute/presentCall 时不凭空合成
    const bare: JobToolDefinitionLike = {
      name: JOB_OUTPUT_TOOL_NAME,
      description: 'Host description',
      parameters: { type: 'object', properties: { job_id: { type: 'string' } } },
    };
    const bareSlimmed = slimJobOutputDefinition(bare);
    expect(bareSlimmed?.description).toBe(JOB_OUTPUT_DESCRIPTION);
    expect(bareSlimmed?.parameters).toBe(bare.parameters);
    expect(bareSlimmed?.execute).toBeUndefined();
    expect(bareSlimmed?.presentCall).toBeUndefined();
  });

  it('resolveJobOutput 优先走 registered 并在方法缺失时回退 get', () => {
    const { tool } = makeJobOutputTool();
    const agent = { id: 'a', ctx: {} } as unknown as JobAgentLike;

    const getFallback = vi.fn(() => tool);
    expect(resolveJobOutput({ get: getFallback, register: () => () => {} }, agent)).toBe(tool);
    expect(getFallback).toHaveBeenCalledWith(JOB_OUTPUT_TOOL_NAME, agent);

    // registered 存在但返回 undefined 时不误退到 get
    const registeredUndefined = vi.fn(() => undefined);
    const getUnused = vi.fn(() => tool);
    expect(
      resolveJobOutput(
        { registered: registeredUndefined, get: getUnused, register: () => () => {} },
        agent,
      ),
    ).toBeUndefined();
    expect(registeredUndefined).toHaveBeenCalledWith(JOB_OUTPUT_TOOL_NAME, agent);
    expect(getUnused).not.toHaveBeenCalled();
  });
});

describe('apply 生命周期：影子同步、冲突跳过与停用回退', () => {
  it('原生与 PTC 预设同步覆盖 job_output，隐藏工具与私有冲突均安全跳过且不在全局注册', async () => {
    const host = makeHost();
    const { tool, execute } = makeJobOutputTool();
    host.baseTools.set(JOB_OUTPUT_TOOL_NAME, tool);

    const customTool: JobToolDefinitionLike = {
      name: JOB_OUTPUT_TOOL_NAME,
      description: 'Custom scoped job_output',
      parameters: { type: 'object', properties: { job_id: { type: 'string' } } },
    };
    const nativeAgent = host.makeAgent('native-1');
    const ptcAgent = host.makeAgent('ptc-1', { ptc: true });
    const minimalAgent = host.makeAgent('minimal-1', { hideJobTools: true });
    const customAgent = host.makeAgent('custom-1', { preRegistered: customTool });
    host.liveAgents.push(nativeAgent, ptcAgent, minimalAgent, customAgent);

    expect(host.getTool(JOB_OUTPUT_TOOL_NAME, ptcAgent)).toBeUndefined();
    expect(() => apply(host.ctx)).not.toThrow();
    expect(host.mock._registeredTools).toHaveLength(0);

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

    expect(host.scopedTools.get(minimalAgent)?.has(JOB_OUTPUT_TOOL_NAME)).toBe(false);
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, customAgent)).toBe(customTool);
  });

  it('响应 agent/created、tools/change 热替换与 agent/disposed 且不重复套娃', async () => {
    const host = makeHost();
    const first = makeJobOutputTool();
    host.baseTools.set(JOB_OUTPUT_TOOL_NAME, first.tool);
    apply(host.ctx);

    const lateAgent = host.makeAgent('late-1');
    host.liveAgents.push(lateAgent);
    host.mock._emit('agent/created', {});
    host.mock._emit('agent/created', { agent: lateAgent });

    const shadow1 = host.registeredTool(JOB_OUTPUT_TOOL_NAME, lateAgent);
    expect(shadow1?.description).toBe(JOB_OUTPUT_DESCRIPTION);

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

    host.mock._emit('agent/disposed', {});
    host.mock._emit('agent/disposed', { agent: lateAgent });
    expect(host.scopedTools.get(lateAgent)?.has(JOB_OUTPUT_TOOL_NAME)).toBe(false);
  });

  it('停用后释放监听与全部影子恢复宿主原样，重新启用同步恢复', async () => {
    const host = makeHost();
    const { tool } = makeJobOutputTool();
    host.baseTools.set(JOB_OUTPUT_TOOL_NAME, tool);
    const nativeAgent = host.makeAgent('native-1');
    const ptcAgent = host.makeAgent('ptc-1', { ptc: true });
    host.liveAgents.push(nativeAgent, ptcAgent);

    apply(host.ctx);
    expect(host.listeners).toHaveLength(1);
    const activePrompt = await host.runWaterfall(makeAssembly(), withToolStep(['job_output']));
    expect(activePrompt.sections[1].text).toBe(JOB_WAIT_RULE);

    host.dispose();
    expect(host.listeners).toHaveLength(0);
    const restoredAssembly = makeAssembly();
    const afterDispose = await host.runWaterfall(restoredAssembly, withToolStep(['job_output']));
    expect(afterDispose).toBe(restoredAssembly);
    expect(afterDispose.sections[1].text).toContain(HOST_WORDING);
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, nativeAgent)).toBe(tool);
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, ptcAgent)).toBe(tool);

    apply(host.ctx);
    expect(host.listeners).toHaveLength(1);
    const reEnabled = await host.runWaterfall(makeAssembly(), withToolStep(['job_output']));
    expect(reEnabled.sections[1].text).toBe(JOB_WAIT_RULE);
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, nativeAgent)?.description).toBe(
      JOB_OUTPUT_DESCRIPTION,
    );
    expect(host.registeredTool(JOB_OUTPUT_TOOL_NAME, ptcAgent)?.description).toBe(
      JOB_OUTPUT_DESCRIPTION,
    );
  });
});
