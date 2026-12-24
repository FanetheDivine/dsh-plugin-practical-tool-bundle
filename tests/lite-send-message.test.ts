// 简洁模式 send_message 子行测试：工具注册、执行映射、参数校验与身份文本。
import { describe, expect, it, vi } from 'vitest';

import {
  type AgentLike,
  apply,
  IDENTITY_SECTION,
  identityText,
  inject,
  name,
  type SendMessageArgs,
  TOOL_NAME,
} from '../src/lite-send-message/index.ts';
import { makeCtx } from './helpers.ts';

/** 一次工具注册。 */
interface RegisteredTool {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, { type: string; description: string }>;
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
    exec: { agent?: AgentLike; signal?: AbortSignal },
  ) => Promise<{ messageId: string }>;
}

/** 一次上下文注册。 */
interface RegisteredContext {
  name: string;
  order: number;
  required: boolean;
  interpolate: boolean;
  text: (input: { agent?: AgentLike }) => string;
}

/** 构造带工具、子代理与提示词服务的 ctx。 */
function makeHost() {
  const ctx = makeCtx();
  const tools: RegisteredTool[] = [];
  const contexts: RegisteredContext[] = [];
  const disposed: string[] = [];
  const resolveName = vi.fn(
    async (_sender: AgentLike, name: string, _signal: AbortSignal) => `id:${name}`,
  );
  const sendMessage = vi.fn(async () => 'message-1');
  const subagents = {
    namesOf: (agent: AgentLike) =>
      agent.id === 'lead' ? { self: 'lead' } : { self: agent.id, parent: 'lead' },
    resolveName,
    sendMessage,
  };
  const systemPrompt = {
    context(spec: RegisteredContext) {
      contexts.push(spec);
      return () => disposed.push(spec.name);
    },
    getContextOrder: () => 120,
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
  return { ctx, tools, contexts, disposed, resolveName, sendMessage, subagents };
}

describe('lite-send-message', () => {
  it('插件名与依赖固定', () => {
    expect(name).toBe('lite-send-message');
    expect(inject).toEqual(['tools', 'subagents', 'systemPrompt']);
  });

  it('注册一个 send_message 工具', () => {
    const host = makeHost();
    apply(host.ctx);
    expect(host.tools).toHaveLength(1);
    const tool = host.tools[0] as RegisteredTool;
    expect(tool.name).toBe(TOOL_NAME);
    expect(tool.parameters.type).toBe('object');
    expect(tool.parameters.required).toEqual(['agent', 'message']);
    expect(Object.keys(tool.parameters.properties)).toEqual(['agent', 'message']);
    expect(tool.output.schema.required).toEqual(['messageId']);
  });

  it('渲染文本与官方一致', () => {
    const host = makeHost();
    apply(host.ctx);
    const tool = host.tools[0] as RegisteredTool;
    expect(tool.output.render({ agent: 'worker', message: 'hi' }, { messageId: 'm' })).toEqual([
      { type: 'text', text: 'message delivered to agent worker' },
    ]);
  });

  it('执行时传入 Agent 对象与必传 AbortSignal 解析并发送一个文本块', async () => {
    const host = makeHost();
    apply(host.ctx);
    const tool = host.tools[0] as RegisteredTool;
    const sender = { id: 'lead' };
    const result = await tool.execute({ agent: 'worker', message: 'hello' }, { agent: sender });
    expect(result).toEqual({ messageId: 'message-1' });
    expect(host.resolveName).toHaveBeenCalledWith(sender, 'worker', expect.any(AbortSignal));
    expect(host.sendMessage).toHaveBeenCalledWith(
      sender,
      'id:worker',
      [{ type: 'text', text: 'hello' }],
      { signal: undefined },
    );
  });

  it('参数为空或缺少调用者时抛错', async () => {
    const host = makeHost();
    apply(host.ctx);
    const tool = host.tools[0] as RegisteredTool;
    await expect(
      tool.execute({ agent: '', message: 'x' }, { agent: { id: 'lead' } }),
    ).rejects.toThrow();
    await expect(
      tool.execute({ agent: 'worker', message: '  ' }, { agent: { id: 'lead' } }),
    ).rejects.toThrow();
    await expect(tool.execute({ agent: 'worker', message: 'x' }, {})).rejects.toThrow();
    expect(host.sendMessage).not.toHaveBeenCalled();
  });

  it('注册身份上下文：段名、段位与必填标记固定', () => {
    const host = makeHost();
    apply(host.ctx);
    expect(host.contexts).toHaveLength(1);
    const context = host.contexts[0] as RegisteredContext;
    expect(context.name).toBe(IDENTITY_SECTION);
    expect(context.order).toBe(120);
    expect(context.required).toBe(true);
    expect(context.interpolate).toBe(false);
  });

  it('身份文本区分根代理与子代理', () => {
    const host = makeHost();
    expect(identityText(host.subagents, { id: 'lead' })).toBe(
      'You are the root agent. Your name is "lead". ' +
        'To message a subagent you started, use send_message({ agent: "<agent-name>", message: "..." }).',
    );
    expect(identityText(host.subagents, { id: 'agent-1' })).toBe(
      'You are a subagent delegated by agent "lead".' +
        '\nYour name is "agent-1". To message your parent, use send_message({ agent: "lead", message: "..." }).',
    );
    expect(identityText(host.subagents, undefined)).toBe('');
  });

  it('无法解析代理时给回退文本并只序列化 agent.id', () => {
    const host = makeHost();
    const failing = {
      ...host.subagents,
      namesOf: () => {
        throw new Error('unauthorized');
      },
    };
    expect(identityText(failing, { id: 'orphan' })).toBe(
      'Your agent id is "orphan". Your subagent tree root is unavailable.',
    );
  });

  it('卸载时释放工具与上下文', () => {
    const host = makeHost();
    apply(host.ctx);
    host.ctx._dispose();
    expect(host.disposed).toHaveLength(2);
  });
});
