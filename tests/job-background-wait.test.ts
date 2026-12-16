// 后台任务等待行测试：瀑布替换、可见性判定、宿主原文缺席与段落顺序。
import { describe, expect, it } from 'vitest';
import type {
  AssembleContextLike,
  AssembledSectionLike,
  AssembleListener,
  PromptPresentationLike,
} from '../src/job-background-wait/index.ts';
import {
  apply,
  declaresSdkTool,
  inject,
  name,
  PTC_SDK_SECTION,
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

/** 构造只声明指定工具名的模型步。 */
function makeToolStep(toolNames: readonly string[]) {
  return { declarations: toolNames.map((name) => ({ name })) };
}

/** 在公共模拟 ctx 上安装可卸载的瀑布监听。 */
function makeHost() {
  const ctx = makeCtx();
  const listeners: AssembleListener[] = [];
  Object.assign(ctx as unknown as Record<string, unknown>, {
    on(_event: string, listener: AssembleListener) {
      listeners.push(listener);
      return () => {
        const index = listeners.indexOf(listener);
        if (index >= 0) listeners.splice(index, 1);
        return true;
      };
    },
  });
  return {
    ctx: ctx as unknown as Context,
    mock: ctx,
    listeners,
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
    expect(inject).toEqual(['systemPrompt']);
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

  it('SDK 工具声明识别只匹配顶层属性行', () => {
    const text =
      'declare const tools: {\n  job_kill: {\n    job_id: string;\n    job_output: string;\n  };\n};';
    expect(declaresSdkTool(text, 'job_kill')).toBe(true);
    expect(declaresSdkTool(text, 'job_output')).toBe(false);
  });
});

describe('job-background-wait 停用回退', () => {
  it('停用后释放监听，装配回到宿主原文', async () => {
    const host = makeHost();
    apply(host.ctx);
    host.dispose();
    expect(host.listeners).toHaveLength(0);
    const assembly = makeAssembly();
    const result = await runWaterfall(host.listeners, assembly, withToolStep(['job_output']));
    expect(result).toBe(assembly);
    expect(result.sections[1].text).toContain(HOST_WORDING);
  });

  it('重新启用后恢复规则', async () => {
    const host = makeHost();
    apply(host.ctx);
    host.dispose();
    apply(host.ctx);
    expect(host.listeners).toHaveLength(1);
    const result = await runWaterfall(host.listeners, makeAssembly(), withToolStep(['job_output']));
    expect(result.sections.find((section) => section.name === HOST_SECTION_NAME)?.text).toBe(
      JOB_WAIT_RULE,
    );
  });
});

describe('job-background-wait 副作用边界', () => {
  it('不改写动态上下文与变量，也不注册工具', async () => {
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
