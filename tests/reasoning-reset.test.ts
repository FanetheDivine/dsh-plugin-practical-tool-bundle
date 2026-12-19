// 清理推理块行测试：失败分类、去推理块副本、消息投影、表面节点列举与每步一次重试边界。
import type { Message } from '@deepseek-ai/dsh-llm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  apply,
  classifyReasoningFailure,
  type MessageProjection,
  type ProjectionContext,
  type ProjectionEvent,
  RESET_RECORD,
  type ReasoningSession,
  reasoningNodes,
  reasoningResetProjection,
  withoutReasoning,
} from '../src/reasoning-reset/index.ts';
import type { Context } from '../src/types.ts';

/** 可替换的宿主侧副作用：冻结消息与写插件记录。 */
const host = vi.hoisted(() => ({
  freezeMessage: vi.fn((message: unknown) => Object.freeze(message as object)),
  appendPluginRecord: vi.fn((_session: unknown, _type: string, _data: unknown) => 1),
}));

vi.mock('../src/reasoning-reset/host.ts', () => host);

/** 把测试里的普通对象当作宿主消息使用。 */
function asMessage(value: unknown): Message {
  return value as unknown as Message;
}

/** 一条带推理块、文本与 replayState 的助手消息。 */
function assistantWithReasoning(text = 'answer') {
  return {
    id: 'msg-assistant',
    role: 'assistant',
    content: [
      { type: 'reasoning', text: 'thinking' },
      { type: 'text', text },
    ],
    source: {
      kind: 'model',
      provider: 'anthropic',
      model: 'claude',
      replayState: { signature: 'sig' },
    },
  };
}

/** 假会话：表面节点、单事件读取与派生消息。 */
function makeSession({
  nodes,
  events,
  derived = new Map(),
}: {
  nodes: number[];
  events: Map<number, ProjectionEvent>;
  derived?: Map<number, Message | null>;
}): ReasoningSession {
  return {
    surface: { nodes },
    eventAt: (seq) => events.get(seq),
    deriveEventMessage: (event) => derived.get(event.seq) ?? null,
  };
}

/** 假会话：节点 7 是一条带推理块的助手消息。 */
function sessionWithReasoning(): ReasoningSession {
  const message = assistantWithReasoning();
  return makeSession({
    nodes: [7],
    events: new Map([[7, { seq: 7, type: 'assistant/message', data: { message } }]]),
    derived: new Map([[7, asMessage(message)]]),
  });
}

/** 一次 emit 的结果与 `next` 调用记录。 */
interface EmitResult {
  result: unknown;
  next: ReturnType<typeof vi.fn>;
}

/** 假宿主上下文：记录投影注册、effect 清理、事件监听与日志。 */
interface FakeHost {
  ctx: Context;
  projections: MessageProjection[];
  registered: MessageProjection[];
  logs: Array<{ level: 'warn' | 'error'; message: string }>;
  emit(type: string, payload: unknown): Promise<EmitResult>;
  dispose(): void;
}

/** 构造一个假宿主上下文。 */
function makeHost(
  options: {
    initial?: MessageProjection[];
    onRegister?: (projection: MessageProjection) => void;
  } = {},
): FakeHost {
  const projections = [...(options.initial ?? [])];
  const registered: MessageProjection[] = [];
  const logs: Array<{ level: 'warn' | 'error'; message: string }> = [];
  const effects: Array<() => void> = [];
  const listeners = new Map<string, ((...args: unknown[]) => unknown)[]>();
  const sessions = {
    get messageProjections() {
      return projections;
    },
    registerMessageProjection(projection: MessageProjection) {
      options.onRegister?.(projection);
      registered.push(projection);
      projections.push(projection);
      return async () => {
        const index = projections.indexOf(projection);
        if (index >= 0) projections.splice(index, 1);
      };
    },
  };
  const logger = {
    debug: () => undefined,
    info: () => undefined,
    warn: (message: string) => logs.push({ level: 'warn', message }),
    error: (message: string) => logs.push({ level: 'error', message }),
  };
  const ctx = {
    sessions,
    logger,
    effect(execute: () => () => void) {
      const release = execute();
      effects.push(release);
      return release;
    },
    on(type: string, listener: (...args: unknown[]) => unknown) {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
      return () => true;
    },
  };
  return {
    ctx: ctx as unknown as Context,
    projections,
    registered,
    logs,
    async emit(type, payload) {
      const next = vi.fn(() => 'next');
      let result: unknown;
      for (const listener of listeners.get(type) ?? []) {
        result = await listener(payload, next);
      }
      return { result, next };
    },
    dispose() {
      for (const release of effects.splice(0)) release();
    },
  };
}

beforeEach(() => {
  host.freezeMessage.mockReset();
  host.freezeMessage.mockImplementation((message: unknown) => Object.freeze(message as object));
  host.appendPluginRecord.mockReset();
  host.appendPluginRecord.mockImplementation(() => 1);
});

describe('classifyReasoningFailure', () => {
  it('识别 OpenAI invalid_encrypted_content 错误码与纯文案形式', () => {
    expect(
      classifyReasoningFailure({
        code: 'invalid_encrypted_content',
        message: 'The encrypted content for item rs_1 could not be verified.',
      }),
    ).toBe('encrypted-content');
    expect(
      classifyReasoningFailure({
        code: 'INVALID_ENCRYPTED_CONTENT',
      }),
    ).toBe('encrypted-content');
    expect(
      classifyReasoningFailure({
        message: 'Encrypted content could not be decrypted or parsed.',
      }),
    ).toBe('encrypted-content');
    expect(
      classifyReasoningFailure({
        message: 'encrypted_content verification failed',
      }),
    ).toBe('encrypted-content');
  });

  it('识别 thinking 签名、跨会话绑定与 thinking.block_binding 失败', () => {
    expect(
      classifyReasoningFailure({
        status: 400,
        code: 'INVALID_REQUEST',
        message: 'Invalid `signature` in `thinking` block',
      }),
    ).toBe('thinking-signature');
    expect(
      classifyReasoningFailure({
        code: 'INVALID_REQUEST',
        message: 'thinking block bound to a different conversation',
      }),
    ).toBe('thinking-signature');
    expect(
      classifyReasoningFailure({
        code: 'thinking.block_binding',
        message: 'rejected',
      }),
    ).toBe('thinking-signature');
    expect(
      classifyReasoningFailure({
        code: 'signature_mismatch',
        message: 'unable to verify thinking payload',
      }),
    ).toBe('thinking-signature');
  });

  it('两类特征同时出现时优先归类为 encrypted-content', () => {
    expect(
      classifyReasoningFailure({
        code: 'invalid_encrypted_content',
        message: 'Invalid signature in thinking block',
      }),
    ).toBe('encrypted-content');
  });

  it('无关错误、单侧关键词、空值与非对象输入返回 undefined', () => {
    expect(
      classifyReasoningFailure({
        status: 400,
        code: 'INVALID_REQUEST',
        message: 'bad request',
      }),
    ).toBeUndefined();
    expect(
      classifyReasoningFailure({
        message: 'thinking budget exceeded',
      }),
    ).toBeUndefined();
    expect(
      classifyReasoningFailure({
        message: 'signature header missing',
      }),
    ).toBeUndefined();
    expect(
      classifyReasoningFailure({
        message: `encrypted content ${'x'.repeat(200)} invalid`,
      }),
    ).toBeUndefined();
    expect(classifyReasoningFailure({})).toBeUndefined();
    expect(classifyReasoningFailure({ message: '', code: '' })).toBeUndefined();
    expect(classifyReasoningFailure({ message: 400, code: null })).toBeUndefined();
    expect(classifyReasoningFailure(null)).toBeUndefined();
    expect(classifyReasoningFailure(undefined)).toBeUndefined();
    expect(classifyReasoningFailure('invalid_encrypted_content')).toBeUndefined();
  });
});

describe('withoutReasoning', () => {
  it('移除多个顶层推理块并保留 text、tool-call 与嵌套非推理块，且不修改原消息', () => {
    const original = {
      id: 'msg-1',
      role: 'assistant',
      meta: { turn: 2 },
      content: [
        { type: 'reasoning', text: 'first thought' },
        { type: 'text', text: 'answer' },
        { type: 'reasoning', text: 'second thought' },
        {
          type: 'tool-call',
          id: 'call-1',
          name: 'read',
          arguments: '{}',
          nested: { content: [{ type: 'reasoning', text: 'inner payload' }] },
        },
      ],
      source: { kind: 'model', provider: 'openai', model: 'gpt' },
    };
    const snapshot = structuredClone(original);

    const stripped = withoutReasoning(original);
    expect(stripped?.content).toEqual([
      { type: 'text', text: 'answer' },
      {
        type: 'tool-call',
        id: 'call-1',
        name: 'read',
        arguments: '{}',
        nested: { content: [{ type: 'reasoning', text: 'inner payload' }] },
      },
    ]);
    expect(stripped?.id).toBe('msg-1');
    expect(stripped?.meta).toEqual({ turn: 2 });
    expect(stripped?.source).toEqual({ kind: 'model', provider: 'openai', model: 'gpt' });
    expect(original).toEqual(snapshot);
  });

  it('仅含单个或多个推理块时留一个空格文本块', () => {
    const single = withoutReasoning({ content: [{ type: 'reasoning', text: 'thinking' }] });
    expect(single?.content).toEqual([{ type: 'text', text: ' ' }]);

    const multi = withoutReasoning({
      content: [
        { type: 'reasoning', text: 'one' },
        { type: 'reasoning', text: 'two' },
      ],
    });
    expect(multi?.content).toEqual([{ type: 'text', text: ' ' }]);
  });

  it('丢弃 source.replayState，保留其余来源字段，无 source 时不补字段', () => {
    const withReplay = withoutReasoning({
      content: [
        { type: 'reasoning', text: 'thinking' },
        { type: 'text', text: 'answer' },
      ],
      source: {
        kind: 'model',
        provider: 'anthropic',
        model: 'claude',
        replayState: { signature: 'sig' },
      },
    });
    expect(withReplay?.source).toEqual({ kind: 'model', provider: 'anthropic', model: 'claude' });

    const noSource = withoutReasoning({
      content: [{ type: 'reasoning', text: 'thinking' }],
    });
    expect('source' in (noSource ?? {})).toBe(false);

    const primitiveSource = withoutReasoning({
      content: [{ type: 'reasoning', text: 'thinking' }],
      source: 'manual',
    });
    expect(primitiveSource?.source).toBe('manual');
  });

  it('空消息、无推理块、非数组 content 与非法输入返回 undefined', () => {
    expect(withoutReasoning({ content: [{ type: 'text', text: 'answer' }] })).toBeUndefined();
    expect(withoutReasoning({ content: [] })).toBeUndefined();
    expect(withoutReasoning({ content: 'plain string' })).toBeUndefined();
    expect(withoutReasoning({ content: [null, 'raw', { type: 'text' }] })).toBeUndefined();
    expect(withoutReasoning({})).toBeUndefined();
    expect(withoutReasoning(null)).toBeUndefined();
    expect(withoutReasoning(undefined)).toBeUndefined();
    expect(withoutReasoning('assistant')).toBeUndefined();
  });
});

describe('reasoningResetProjection.project', () => {
  /** 一条已提交的助手事件。 */
  function assistantEvent(seq: number, message: unknown): ProjectionEvent {
    return { seq, type: 'assistant/message', data: { message } };
  }

  /** 历史：从 baseSeq 起的一段事件窗口。 */
  function contextOf(events: ProjectionEvent[], baseSeq: number): ProjectionContext {
    return { events, baseSeq, messages: new Map() };
  }

  it('seqs 缺失、非数组或为空时抛错', () => {
    const context = contextOf([], 1);
    expect(() =>
      reasoningResetProjection.project({ seq: 9, type: RESET_RECORD, data: {} }, context),
    ).toThrow(/"seqs" must be a nonempty array/);
    expect(() =>
      reasoningResetProjection.project({ seq: 9, type: RESET_RECORD, data: { seqs: [] } }, context),
    ).toThrow(/"seqs" must be a nonempty array/);
    expect(() =>
      reasoningResetProjection.project(
        { seq: 9, type: RESET_RECORD, data: { seqs: '3' } },
        context,
      ),
    ).toThrow(/"seqs" must be a nonempty array/);
    expect(() => reasoningResetProjection.project({ seq: 9, type: RESET_RECORD }, context)).toThrow(
      /"seqs" must be a nonempty array/,
    );
  });

  it('seq 指向非 assistant/message、越界或 seq 不匹配时抛错', () => {
    const nonAssistant = contextOf([{ seq: 3, type: 'user/message', data: {} }], 3);
    expect(() =>
      reasoningResetProjection.project(
        { seq: 4, type: RESET_RECORD, data: { seqs: [3] } },
        nonAssistant,
      ),
    ).toThrow(/seq 3 is not a committed assistant\/message event/);

    const window = contextOf([assistantEvent(3, assistantWithReasoning())], 3);
    expect(() =>
      reasoningResetProjection.project({ seq: 4, type: RESET_RECORD, data: { seqs: [5] } }, window),
    ).toThrow(/seq 5 is not a committed assistant\/message event/);
    expect(() =>
      reasoningResetProjection.project({ seq: 4, type: RESET_RECORD, data: { seqs: [2] } }, window),
    ).toThrow(/seq 2 is not a committed assistant\/message event/);

    const mismatchedSeq = contextOf([assistantEvent(99, assistantWithReasoning())], 3);
    expect(() =>
      reasoningResetProjection.project(
        { seq: 4, type: RESET_RECORD, data: { seqs: [3] } },
        mismatchedSeq,
      ),
    ).toThrow(/seq 3 is not a committed assistant\/message event/);
  });

  it('批量投影按 seq 返回冻结消息，跳过无推理块或事件无消息的节点', () => {
    const context = contextOf(
      [
        assistantEvent(3, assistantWithReasoning('first')),
        assistantEvent(4, { content: [{ type: 'text', text: 'already clean' }] }),
        { seq: 5, type: 'assistant/message' },
        assistantEvent(6, { content: [{ type: 'reasoning', text: 'only thought' }] }),
      ],
      3,
    );
    const changed = reasoningResetProjection.project(
      { seq: 7, type: RESET_RECORD, data: { seqs: [3, 4, 5, 6] } },
      context,
    );
    expect([...changed.keys()]).toEqual([3, 6]);
    expect(Object.isFrozen(changed.get(3))).toBe(true);
    expect(Object.isFrozen(changed.get(6))).toBe(true);
    expect(host.freezeMessage).toHaveBeenCalledTimes(2);
    expect(host.freezeMessage.mock.calls[0]?.[0]).toMatchObject({
      content: [{ type: 'text', text: 'first' }],
      source: { kind: 'model', provider: 'anthropic', model: 'claude' },
    });
    expect(host.freezeMessage.mock.calls[1]?.[0]).toMatchObject({
      content: [{ type: 'text', text: ' ' }],
    });
  });

  it('优先使用 context.messages 中已投影消息：无推理块时跳过，有推理块时基于它去块', () => {
    const messages = new Map<number, Message>([
      [3, asMessage({ content: [{ type: 'text', text: 'clean' }] })],
      [
        4,
        asMessage({
          content: [
            { type: 'reasoning', text: 'projected thought' },
            { type: 'text', text: 'projected text' },
          ],
        }),
      ],
    ]);
    const context: ProjectionContext = {
      events: [
        assistantEvent(3, assistantWithReasoning('raw-3')),
        assistantEvent(4, assistantWithReasoning('raw-4')),
      ],
      baseSeq: 3,
      messages,
    };
    const changed = reasoningResetProjection.project(
      { seq: 5, type: RESET_RECORD, data: { seqs: [3, 4] } },
      context,
    );
    expect([...changed.keys()]).toEqual([4]);
    expect(host.freezeMessage).toHaveBeenCalledTimes(1);
    expect(host.freezeMessage.mock.calls[0]?.[0]).toMatchObject({
      content: [{ type: 'text', text: 'projected text' }],
    });
  });
});

describe('reasoningNodes', () => {
  it('按表面顺序只列出仍带推理块的助手消息，派生为空时退回事件自带消息', () => {
    const withReasoning = assistantWithReasoning();
    const clean = { content: [{ type: 'text', text: 'done' }] };
    const events = new Map<number, ProjectionEvent>([
      [1, { seq: 1, type: 'assistant/message', data: { message: withReasoning } }],
      [2, { seq: 2, type: 'assistant/message', data: { message: withReasoning } }],
      [3, { seq: 3, type: 'user/message', data: { message: withReasoning } }],
      [4, { seq: 4, type: 'assistant/message', data: { message: assistantWithReasoning('four') } }],
    ]);
    const derived = new Map<number, Message | null>([
      [1, asMessage(withReasoning)],
      // 节点 2 已被前序投影清理，不应再次入选。
      [2, asMessage(clean)],
      // 节点 4 的派生消息为空时退回事件自带消息。
      [4, null],
    ]);
    // 节点 99 在 eventAt 中缺失，应安全跳过。
    const session = makeSession({ nodes: [1, 2, 3, 99, 4], events, derived });
    expect(reasoningNodes(session)).toEqual([1, 4]);
  });

  it('空表面或无推理块消息时返回空数组', () => {
    expect(reasoningNodes(makeSession({ nodes: [], events: new Map() }))).toEqual([]);
    expect(
      reasoningNodes(
        makeSession({
          nodes: [1, 2],
          events: new Map([
            [1, { seq: 1, type: 'user/message', data: {} }],
            [2, { seq: 2, type: 'assistant/message', data: { message: {} } }],
          ]),
        }),
      ),
    ).toEqual([]);
  });
});

describe('apply 每步一次与异常边界', () => {
  it('注册投影并在 effect 释放时注销，已有同类型投影时跳过注册', () => {
    const fake = makeHost();
    apply(fake.ctx);
    expect(fake.registered.map((item) => item.type)).toEqual([RESET_RECORD]);
    expect(fake.projections.map((item) => item.type)).toEqual([RESET_RECORD]);
    fake.dispose();
    expect(fake.projections).toEqual([]);

    const existing: MessageProjection = { type: RESET_RECORD, project: () => new Map() };
    const already = makeHost({ initial: [existing] });
    apply(already.ctx);
    expect(already.registered).toEqual([]);
    expect(already.projections).toEqual([existing]);
  });

  it('初始化注册投影抛错时记录错误并保持惰性不重试', async () => {
    const fake = makeHost({
      onRegister: () => {
        throw new Error('registry locked');
      },
    });
    apply(fake.ctx);
    expect(fake.logs.some((entry) => entry.level === 'error')).toBe(true);

    const emitted = await fake.emit('agent/request-error', {
      agent: { session: sessionWithReasoning() },
      turn: 1,
      step: 1,
      failure: { code: 'INVALID_REQUEST', message: 'Invalid `signature` in `thinking` block' },
    });
    expect(emitted.result).toBeUndefined();
    expect(host.appendPluginRecord).not.toHaveBeenCalled();
  });

  it('同一 (turn, step) 仅重试一次；切换 step、turn 或不同 agent 可重新重试', async () => {
    const fake = makeHost();
    apply(fake.ctx);
    const agentA = { session: sessionWithReasoning() };
    const agentB = { session: sessionWithReasoning() };
    const failure = {
      code: 'invalid_encrypted_content',
      message: 'could not be decrypted',
    };

    // 同一步第 1 次失败 -> 写入记录并重试
    const first = await fake.emit('agent/request-error', {
      agent: agentA,
      turn: 2,
      step: 3,
      failure,
      signal: { aborted: false },
    });
    expect(first.result).toEqual({ kind: 'retry' });
    expect(host.appendPluginRecord).toHaveBeenCalledWith(agentA.session, RESET_RECORD, {
      seqs: [7],
      reason: 'encrypted-content',
      code: 'invalid_encrypted_content',
    });

    // 同一步第 2 次失败 -> 放行 next
    const second = await fake.emit('agent/request-error', {
      agent: agentA,
      turn: 2,
      step: 3,
      failure,
    });
    expect(second.result).toBe('next');
    expect(second.next).toHaveBeenCalledTimes(1);

    // 同一 agent 进入新 step -> 允许再次重试
    const nextStep = await fake.emit('agent/request-error', {
      agent: agentA,
      turn: 2,
      step: 4,
      failure,
    });
    expect(nextStep.result).toEqual({ kind: 'retry' });

    // 同一 agent 进入新 turn -> 允许再次重试
    const nextTurn = await fake.emit('agent/request-error', {
      agent: agentA,
      turn: 3,
      step: 4,
      failure,
    });
    expect(nextTurn.result).toEqual({ kind: 'retry' });

    // 另一个 agent 独立记账 -> 允许重试
    const otherAgent = await fake.emit('agent/request-error', {
      agent: agentB,
      turn: 2,
      step: 3,
      failure,
    });
    expect(otherAgent.result).toEqual({ kind: 'retry' });
    expect(host.appendPluginRecord).toHaveBeenCalledTimes(4);
  });

  it('signal.aborted、非目标错误或无可清理节点时直接 next', async () => {
    const fake = makeHost();
    apply(fake.ctx);
    const recoverable = {
      code: 'INVALID_REQUEST',
      message: 'Invalid `signature` in `thinking` block',
    };

    const aborted = await fake.emit('agent/request-error', {
      agent: { session: sessionWithReasoning() },
      turn: 1,
      step: 1,
      failure: recoverable,
      signal: { aborted: true },
    });
    expect(aborted.result).toBe('next');
    expect(aborted.next).toHaveBeenCalledTimes(1);

    const unrelated = await fake.emit('agent/request-error', {
      agent: { session: sessionWithReasoning() },
      turn: 1,
      step: 1,
      failure: { code: 'INVALID_REQUEST', message: 'bad request' },
    });
    expect(unrelated.result).toBe('next');

    const noNodes = await fake.emit('agent/request-error', {
      agent: {
        session: makeSession({
          nodes: [1],
          events: new Map([[1, { seq: 1, type: 'assistant/message', data: { message: {} } }]]),
        }),
      },
      turn: 1,
      step: 1,
      failure: recoverable,
    });
    expect(noNodes.result).toBe('next');
    expect(host.appendPluginRecord).not.toHaveBeenCalled();
  });

  it('仅 agent 回到 idle 时清空记账，非 idle 状态保留记账', async () => {
    const fake = makeHost();
    apply(fake.ctx);
    const agent = { session: sessionWithReasoning() };
    const payload = {
      agent,
      turn: 5,
      step: 6,
      failure: { code: 'INVALID_REQUEST', message: 'Invalid `signature` in `thinking` block' },
    };

    expect((await fake.emit('agent/request-error', payload)).result).toEqual({ kind: 'retry' });

    await fake.emit('agent/status', { agent, status: 'running' });
    expect((await fake.emit('agent/request-error', payload)).result).toBe('next');

    await fake.emit('agent/status', { agent, status: 'idle' });
    expect((await fake.emit('agent/request-error', payload)).result).toEqual({ kind: 'retry' });
    expect(host.appendPluginRecord).toHaveBeenCalledTimes(2);
  });

  it('appendPluginRecord 抛错时记录 error 并降级返回 next，不抛出未捕获异常', async () => {
    const fake = makeHost();
    apply(fake.ctx);
    host.appendPluginRecord.mockImplementationOnce(() => {
      throw new Error('session brand mismatch');
    });

    const emitted = await fake.emit('agent/request-error', {
      agent: { session: sessionWithReasoning() },
      turn: 1,
      step: 1,
      failure: { code: 'INVALID_REQUEST', message: 'Invalid `signature` in `thinking` block' },
    });
    expect(emitted.result).toBe('next');
    expect(emitted.next).toHaveBeenCalledTimes(1);
    expect(fake.logs.some((entry) => entry.level === 'error')).toBe(true);
  });

  it('写入前发现投影被旧实例卸载时会补装投影，补装失败时直接 next 不写记录', async () => {
    let failNextRegister = false;
    const fake = makeHost({
      onRegister: () => {
        if (failNextRegister) throw new Error('re-register failed');
      },
    });
    apply(fake.ctx);
    // 模拟旧实例卸载移除了投影
    fake.projections.length = 0;

    const recovered = await fake.emit('agent/request-error', {
      agent: { session: sessionWithReasoning() },
      turn: 1,
      step: 1,
      failure: { code: 'INVALID_REQUEST', message: 'Invalid `signature` in `thinking` block' },
    });
    expect(recovered.result).toEqual({ kind: 'retry' });
    expect(fake.registered).toHaveLength(2);

    // 再次移除投影并令补装失败
    fake.projections.length = 0;
    failNextRegister = true;
    host.appendPluginRecord.mockClear();

    const blocked = await fake.emit('agent/request-error', {
      agent: { session: sessionWithReasoning() },
      turn: 2,
      step: 1,
      failure: { code: 'INVALID_REQUEST', message: 'Invalid `signature` in `thinking` block' },
    });
    expect(blocked.result).toBe('next');
    expect(host.appendPluginRecord).not.toHaveBeenCalled();
  });
});
