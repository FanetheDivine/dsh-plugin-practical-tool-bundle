// 简洁模式 send_message 子行测试：参数校验、身份上下文、signal 透传与下游错误传播边界。
import { describe, expect, it, vi } from 'vitest';

import {
  apply,
  identityText,
  type SendMessageArgs,
  type SubagentsService,
  validateArgs,
} from '../src/lite-send-message/index.ts';
import { makeCtx } from './helpers.ts';

/** 一次工具注册记录。 */
interface RegisteredTool {
  name: string;
  parameters: {
    type: string;
    properties: Record<string, { type: string }>;
    required: string[];
  };
  output: {
    schema: { type: string; properties: Record<string, unknown>; required: string[] };
    render: (
      args: SendMessageArgs,
      value: { messageId: string },
    ) => Array<{ type: string; text: string }>;
  };
  execute: (
    args: SendMessageArgs,
    exec: { agent?: string; signal?: AbortSignal },
  ) => Promise<{ messageId: string }>;
}

/** 一次系统提示词上下文注册记录。 */
interface RegisteredContext {
  name: string;
  order: number;
  required: boolean;
  interpolate: boolean;
  text: (input: { agent?: string }) => string;
}

/** 构造带工具、子代理与系统提示词服务的宿主模拟。 */
function makeHost(options: { contextOrder?: number } = {}) {
  const ctx = makeCtx();
  const tools: RegisteredTool[] = [];
  const contexts: RegisteredContext[] = [];
  const disposed: string[] = [];
  const namesOf = vi.fn((agent: string) =>
    agent === 'lead' ? { self: 'lead' } : { self: agent, parent: 'lead' },
  );
  const resolveName = vi.fn(async (_sender: string, targetName: string, _signal?: AbortSignal) => {
    return `id:${targetName}`;
  });
  const sendMessage = vi.fn(
    async (
      _sender: string,
      _target: string,
      _content: Array<{ type: 'text'; text: string }>,
      _options: { signal?: AbortSignal | undefined },
    ) => 'message-1',
  );
  const subagents: SubagentsService = {
    namesOf,
    resolveName,
    sendMessage,
  };
  const getContextOrder = vi.fn(() => options.contextOrder ?? 120);
  const systemPrompt = {
    context(spec: RegisteredContext) {
      contexts.push(spec);
      return () => disposed.push(spec.name);
    },
    getContextOrder,
  };
  Object.assign(ctx as unknown as Record<string, unknown>, {
    tools: {
      register(tool: RegisteredTool) {
        tools.push(tool);
        return () => disposed.push(tool.name);
      },
    },
    subagents,
    systemPrompt,
  });
  return {
    ctx,
    tools,
    contexts,
    disposed,
    namesOf,
    resolveName,
    sendMessage,
    getContextOrder,
    subagents,
  };
}

describe('validateArgs', () => {
  it('接受非空 agent 与 message', () => {
    expect(() => validateArgs({ agent: 'worker-1', message: 'hello' })).not.toThrow();
  });

  it.each<[string, unknown]>([
    ['空字符串', ''],
    ['全空白', '   \t\n '],
    ['undefined', undefined],
    ['null', null],
    ['数字', 123],
  ])('非法 agent（%s）抛出明确错误', (_label, invalidAgent) => {
    expect(() =>
      validateArgs({ agent: invalidAgent, message: 'hello' } as unknown as SendMessageArgs),
    ).toThrow(new Error('send_message requires a non-empty agent'));
  });

  it.each<[string, unknown]>([
    ['空字符串', ''],
    ['全空白', ' \n\t '],
    ['undefined', undefined],
    ['null', null],
    ['数字', 42],
  ])('非法 message（%s）抛出明确错误', (_label, invalidMessage) => {
    expect(() =>
      validateArgs({ agent: 'worker', message: invalidMessage } as unknown as SendMessageArgs),
    ).toThrow(new Error('send_message requires a non-empty message'));
  });

  it('agent 与 message 同时非法时优先报告 agent 错误', () => {
    expect(() => validateArgs({ agent: '', message: '' })).toThrow(
      new Error('send_message requires a non-empty agent'),
    );
  });
});

describe('identityText', () => {
  it('agent 缺失或为空串时返回空字符串且不查询 namesOf', () => {
    const host = makeHost();
    expect(identityText(host.subagents, undefined)).toBe('');
    expect(identityText(host.subagents, '')).toBe('');
    expect(host.namesOf).not.toHaveBeenCalled();
  });

  it('根代理与子代理输出各自身份标识且正确 JSON 转义名称', () => {
    const customSubagents: SubagentsService = {
      ...makeHost().subagents,
      namesOf: (agent) =>
        agent === 'root' ? { self: 'lead"0' } : { self: 'worker\\1', parent: 'lead"0' },
    };

    const rootText = identityText(customSubagents, 'root');
    expect(rootText).toContain(JSON.stringify('lead"0'));
    expect(rootText).toContain('send_message');
    expect(rootText).not.toContain('delegated');

    const childText = identityText(customSubagents, 'child');
    expect(childText).toContain(JSON.stringify('worker\\1'));
    expect(childText).toContain(JSON.stringify('lead"0'));
    expect(childText).toContain(`agent: ${JSON.stringify('lead"0')}`);
    expect(childText).not.toBe(rootText);
  });

  it('namesOf 抛错时返回包含 agent 标识的降级文本而不抛异常', () => {
    const failing: SubagentsService = {
      ...makeHost().subagents,
      namesOf: () => {
        throw new Error('unauthorized');
      },
    };
    const fallback = identityText(failing, 'orphan-1');
    expect(fallback).toContain(JSON.stringify('orphan-1'));
    expect(fallback).toContain('unavailable');
    expect(fallback).not.toContain('send_message');
  });
});

describe('apply 与 send_message 工具执行', () => {
  it('注册工具与身份上下文，使用宿主返回的动态段位并委托查询', () => {
    const host = makeHost({ contextOrder: 245 });
    apply(host.ctx);

    expect(host.tools).toHaveLength(1);
    const tool = host.tools[0] as RegisteredTool;
    expect(tool.parameters.required).toEqual(['agent', 'message']);
    expect(Object.keys(tool.parameters.properties)).toEqual(['agent', 'message']);
    expect(tool.output.schema.required).toEqual(['messageId']);

    expect(host.getContextOrder).toHaveBeenCalledWith('SUBAGENT_DELEGATION');
    expect(host.contexts).toHaveLength(1);
    const context = host.contexts[0] as RegisteredContext;
    expect(context.order).toBe(245);
    expect(context.required).toBe(true);
    expect(context.interpolate).toBe(false);
    expect(context.text({ agent: 'lead' })).toContain('"lead"');
    expect(context.text({ agent: undefined })).toBe('');
  });

  it('output.render 输出包含动态目标代理名的单个文本块', () => {
    const host = makeHost();
    apply(host.ctx);
    const tool = host.tools[0] as RegisteredTool;

    const blocks = tool.output.render(
      { agent: 'researcher-2', message: 'hi' },
      { messageId: 'm1' },
    );
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.type).toBe('text');
    expect(blocks[0]?.text).toContain('researcher-2');
  });

  it('执行时解析目标、发送文本块并透传 AbortSignal', async () => {
    const host = makeHost();
    apply(host.ctx);
    const tool = host.tools[0] as RegisteredTool;
    const controller = new AbortController();

    const result = await tool.execute(
      { agent: 'worker', message: 'hello' },
      { agent: 'lead', signal: controller.signal },
    );

    expect(result).toEqual({ messageId: 'message-1' });
    expect(host.resolveName).toHaveBeenCalledWith('lead', 'worker', controller.signal);
    expect(host.sendMessage).toHaveBeenCalledWith(
      'lead',
      'id:worker',
      [{ type: 'text', text: 'hello' }],
      { signal: controller.signal },
    );
  });

  it('未传 signal 时以 undefined 透传给下游服务', async () => {
    const host = makeHost();
    apply(host.ctx);
    const tool = host.tools[0] as RegisteredTool;

    await tool.execute({ agent: 'worker', message: 'ping' }, { agent: 'lead' });

    expect(host.resolveName).toHaveBeenCalledWith('lead', 'worker', undefined);
    expect(host.sendMessage).toHaveBeenCalledWith(
      'lead',
      'id:worker',
      [{ type: 'text', text: 'ping' }],
      { signal: undefined },
    );
  });

  it('非法参数或缺少调用者时拒绝并给出精确错误消息，不调用下游服务', async () => {
    const host = makeHost();
    apply(host.ctx);
    const tool = host.tools[0] as RegisteredTool;

    await expect(tool.execute({ agent: '', message: 'x' }, { agent: 'lead' })).rejects.toThrow(
      new Error('send_message requires a non-empty agent'),
    );
    await expect(
      tool.execute({ agent: 'worker', message: '  ' }, { agent: 'lead' }),
    ).rejects.toThrow(new Error('send_message requires a non-empty message'));
    await expect(tool.execute({ agent: 'worker', message: 'x' }, {})).rejects.toThrow(
      new Error('send_message requires a calling agent (exec.agent was undefined)'),
    );
    await expect(tool.execute({ agent: 'worker', message: 'x' }, { agent: '' })).rejects.toThrow(
      new Error('send_message requires a calling agent (exec.agent was undefined)'),
    );

    expect(host.resolveName).not.toHaveBeenCalled();
    expect(host.sendMessage).not.toHaveBeenCalled();
  });

  it('目标代理不存在时透传 resolveName 错误且不调用 sendMessage', async () => {
    const host = makeHost();
    const missingTargetError = new Error('Unknown agent: ghost');
    host.resolveName.mockRejectedValueOnce(missingTargetError);
    apply(host.ctx);
    const tool = host.tools[0] as RegisteredTool;

    await expect(
      tool.execute({ agent: 'ghost', message: 'hello' }, { agent: 'lead' }),
    ).rejects.toBe(missingTargetError);
    expect(host.sendMessage).not.toHaveBeenCalled();
  });

  it('下游 sendMessage 抛错或中止时原样传播错误', async () => {
    const host = makeHost();
    const deliveryError = new Error('target agent closed');
    host.sendMessage.mockRejectedValueOnce(deliveryError);
    apply(host.ctx);
    const tool = host.tools[0] as RegisteredTool;

    await expect(
      tool.execute({ agent: 'worker', message: 'hello' }, { agent: 'lead' }),
    ).rejects.toBe(deliveryError);

    const abortError = new DOMException('aborted', 'AbortError');
    host.sendMessage.mockRejectedValueOnce(abortError);
    await expect(
      tool.execute({ agent: 'worker', message: 'hello' }, { agent: 'lead' }),
    ).rejects.toBe(abortError);
  });

  it('卸载时释放工具与上下文，重复卸载幂等', () => {
    const host = makeHost();
    apply(host.ctx);
    host.ctx._dispose();
    expect(host.disposed).toHaveLength(2);

    host.ctx._dispose();
    expect(host.disposed).toHaveLength(2);
  });
});
