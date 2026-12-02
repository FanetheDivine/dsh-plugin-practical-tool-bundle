// 后台任务等待行测试：瀑布替换、可见性判定、宿主原文缺席与段落顺序。
import { describe, expect, it } from 'vitest';

import type { Context } from '../src/types.ts';
import type {
  AssembleContextLike,
  AssembledSectionLike,
  AssembleListener,
  PromptPresentationLike,
} from '../src/job-background-wait/index.ts';
import { apply, inject, name } from '../src/job-background-wait/index.ts';
import { HOST_SECTION_NAME, JOB_WAIT_RULE } from '../src/job-background-wait/rule.ts';
import { makeCtx } from './helpers.ts';

/** 宿主自带的后台任务提示原文首句，断言替换后不再出现。 */
const HOST_WORDING = 'Track every background job id you start';

/** 一次装配的段落样板：工具说明在前，后台任务段居中，产品段在后。 */
function makeAssembly(): PromptPresentationLike {
  const sections: AssembledSectionLike[] = [
    { name: 'tool:bash', text: 'Run commands.' },
    { name: HOST_SECTION_NAME, text: `${HOST_WORDING}. You are notified in-session when a job finishes.` },
    { name: 'product:shortcuts', text: 'Use the sidebar.' },
  ];
  return {
    sections,
    contexts: [{ name: 'runtime:cwd', text: 'Working directory: /repo' }],
    variables: { model: 'mock-model' },
  };
}

/** 构造只暴露指定工具名的已采纳工具集。 */
function makeToolSet(toolNames: readonly string[]) {
  return {
    view: () => new Map(toolNames.map((toolName) => [toolName, { name: toolName }])),
  };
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
  return { ctx: ctx as unknown as Context, listeners };
}

/** 以单层瀑布调用已注册的监听。 */
async function runWaterfall(
  listeners: readonly AssembleListener[],
  assembly: PromptPresentationLike,
  context: AssembleContextLike,
): Promise<PromptPresentationLike> {
  const dispatch = async (index: number): Promise<PromptPresentationLike> =>
    index >= listeners.length ? assembly : listeners[index](assembly, context, () => dispatch(index + 1));
  return dispatch(0);
}

/** 装配时带指定可见工具。 */
function withTools(toolNames: readonly string[], scope = 'agent-1'): AssembleContextLike {
  return { scope, toolSet: makeToolSet(toolNames) };
}

describe('job-background-wait', () => {
  it('插件名与依赖固定', () => {
    expect(name).toBe('job-background-wait');
    expect(inject).toEqual(['systemPrompt']);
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
    const result = await runWaterfall(host.listeners, assembly, withTools(['job_output']));
    const replaced = result.sections.find((section) => section.name === HOST_SECTION_NAME);
    expect(replaced?.text).toBe(JOB_WAIT_RULE);
  });

  it('段落数量与顺序保持不变', async () => {
    const host = makeHost();
    apply(host.ctx);
    const assembly = makeAssembly();
    const result = await runWaterfall(host.listeners, assembly, withTools(['job_output']));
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
    for (const scope of ['standard', 'ptc', 'lite', 'custom-executor-preset']) {
      const result = await runWaterfall(host.listeners, assembly, withTools(['job_list'], scope));
      const replaced = result.sections.find((section) => section.name === HOST_SECTION_NAME);
      expect(replaced?.text).toBe(JOB_WAIT_RULE);
    }
  });
});
