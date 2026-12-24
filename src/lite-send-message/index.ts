/**
 * 简洁模式的 `send_message` 子行：注册工具与代理身份上下文，不加载官方 subagent-control。
 * 工具语义与官方 `send_message` 一致：工作中下一步收到，空闲时启动新一轮。
 */

import type { Context } from '../types.ts';

/** 插件名，与 lite 预设里的子行 id 一致。 */
export const name = 'lite-send-message';

/** 依赖工具注册、子代理服务与系统提示词。 */
export const inject = ['tools', 'subagents', 'systemPrompt'];

/** 工具名。 */
export const TOOL_NAME = 'send_message';

/** 身份上下文段名。 */
export const IDENTITY_SECTION = 'lite-send-message:identity';

/** 代理实例最小接口。 */
export interface AgentLike {
  readonly id: string;
}

/** 工具参数。 */
export interface SendMessageArgs {
  readonly agent: string;
  readonly message: string;
}

/** 工具执行上下文。 */
interface ToolExecution {
  readonly agent?: AgentLike;
  readonly signal?: AbortSignal;
}

/** 一段渲染输出。 */
interface RenderBlock {
  readonly type: 'text';
  readonly text: string;
}

/** 宿主工具定义结构。 */
interface ToolDefinitionBase {
  readonly name: string;
  readonly description: string;
  readonly parameters: unknown;
  readonly output: {
    readonly schema: unknown;
    readonly render: (
      args: SendMessageArgs,
      value: { readonly messageId: string },
    ) => RenderBlock[];
  };
}

interface ToolDefinition extends ToolDefinitionBase {
  readonly execute: (args: SendMessageArgs, exec: ToolExecution) => Promise<{ messageId: string }>;
}

/** 工具注册服务。 */
interface ToolsService {
  register(tool: ToolDefinition): () => void;
}

/** 子代理服务。 */
export interface SubagentsService {
  namesOf(agent: AgentLike): { self: string; parent?: string };
  resolveName(sender: AgentLike, name: string, signal: AbortSignal): Promise<string>;
  sendMessage(
    sender: AgentLike,
    target: string,
    content: Array<{ type: 'text'; text: string }>,
    options: { signal?: AbortSignal | undefined },
  ): Promise<string>;
}

/** 系统提示词服务。 */
interface SystemPromptService {
  context(spec: {
    name: string;
    order: number;
    required: boolean;
    interpolate: boolean;
    text: (input: { agent?: AgentLike }) => string;
  }): () => void;
  getContextOrder(name: 'SUBAGENT_DELEGATION'): number;
}

/** 宿主上下文。 */
interface HostContext extends Context {
  readonly tools: ToolsService;
  readonly subagents: SubagentsService;
  readonly systemPrompt: SystemPromptService;
}

/** 工具定义。 */
const SEND_MESSAGE: ToolDefinitionBase = {
  name: TOOL_NAME,
  description:
    'Send a message to an agent. A working agent receives it at its next step; an idle agent starts a new turn with it. ' +
    'Returns delivery confirmation.',
  parameters: {
    type: 'object',
    properties: {
      agent: {
        type: 'string',
        description: 'The name of another agent in your subagent tree.',
      },
      message: {
        type: 'string',
        description: 'The message to deliver to the agent.',
      },
    },
    required: ['agent', 'message'],
  },
  output: {
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        messageId: { type: 'string' },
      },
      required: ['messageId'],
    },
    render: (args, _value) => [{ type: 'text', text: `message delivered to agent ${args.agent}` }],
  },
};

/** 身份上下文文本。 */
export function identityText(subagents: SubagentsService, agent: AgentLike | undefined): string {
  if (agent === undefined) return '';
  let names: { self: string; parent?: string };
  try {
    names = subagents.namesOf(agent);
  } catch {
    return `Your agent id is ${JSON.stringify(agent.id)}. Your subagent tree root is unavailable.`;
  }
  if (names.parent === undefined) {
    return (
      `You are the root agent. Your name is ${JSON.stringify(names.self)}. ` +
      'To message a subagent you started, use send_message({ agent: "<agent-name>", message: "..." }).'
    );
  }
  return (
    `You are a subagent delegated by agent ${JSON.stringify(names.parent)}.\n` +
    `Your name is ${JSON.stringify(names.self)}. To message your parent, use send_message({ agent: ${JSON.stringify(names.parent)}, message: "..." }).`
  );
}

/**
 * 校验参数。
 * @param args - 工具调用参数。
 */
export function validateArgs(args: SendMessageArgs): void {
  if (typeof args.agent !== 'string' || args.agent.trim() === '') {
    throw new Error('send_message requires a non-empty agent');
  }
  if (typeof args.message !== 'string' || args.message.trim() === '') {
    throw new Error('send_message requires a non-empty message');
  }
}

/**
 * 插件启用时注册工具与身份上下文。
 * @param ctx - 预设作用域内的宿主上下文。
 */
export function apply(ctx: Context): void {
  const host = ctx as HostContext;
  const tool: ToolDefinition = {
    ...SEND_MESSAGE,
    async execute(args, exec) {
      validateArgs(args);
      const sender = exec.agent;
      if (sender === undefined) {
        throw new Error('send_message requires a calling agent (exec.agent was undefined)');
      }
      const signal = exec.signal ?? new AbortController().signal;
      const target = await host.subagents.resolveName(sender, args.agent, signal);
      const messageId = await host.subagents.sendMessage(
        sender,
        target,
        [{ type: 'text', text: args.message }],
        { signal: exec.signal },
      );
      return { messageId };
    },
  };
  ctx.effect(() => host.tools.register(tool), 'lite-send-message.tool');
  ctx.effect(
    () =>
      host.systemPrompt.context({
        name: IDENTITY_SECTION,
        order: host.systemPrompt.getContextOrder('SUBAGENT_DELEGATION'),
        required: true,
        interpolate: false,
        text: ({ agent }) => identityText(host.subagents, agent),
      }),
    'lite-send-message.identity',
  );
}
