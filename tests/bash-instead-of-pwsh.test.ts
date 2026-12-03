// 替换行测试：平台与引擎判定、按会话可见 pwsh 替换、四个生命周期时机与失败回退。
import { describe, expect, it } from 'vitest';

import {
  HOST_TOOL_WARNING,
  PWSH_TOOL,
  unavailableWarning,
} from '../src/bash-instead-of-pwsh/compose.ts';
import { BASH_DESCRIPTION } from '../src/bash-instead-of-pwsh/description.ts';
import { EXECUTOR_CONFIG, pluginOf } from '../src/bash-instead-of-pwsh/host-plugins.ts';
import {
  type AgentLike,
  applySwap,
  type HostContextLike,
} from '../src/bash-instead-of-pwsh/index.ts';
import type { EngineProbe } from '../src/bash-instead-of-pwsh/probe.ts';

/** 就绪探针。 */
const READY: EngineProbe = { ready: true, enginePath: 'C:/engine/rubash.exe' };

/** 失败探针。 */
const FAILED: EngineProbe = {
  ready: false,
  enginePath: 'C:/engine/rubash.exe',
  reason: 'the packaged engine is missing',
};

/** 一个可观察的 fiber：可 await，可释放。 */
interface FakeFiber extends Promise<void> {
  disposed: boolean;
  dispose(): void;
}

/** 造一个 fiber；释放时执行传入的清理函数。 */
function fiberOf(work: () => void, cleanups: Array<() => void> = []): FakeFiber {
  let disposed = false;
  const promise = Promise.resolve().then(work) as FakeFiber;
  Object.defineProperties(promise, {
    disposed: { get: () => disposed },
    dispose: {
      value: () => {
        if (disposed) return;
        disposed = true;
        for (const cleanup of cleanups.splice(0)) cleanup();
      },
    },
  });
  return promise;
}

/** 一个工具定义：只建模测试用到的字段。 */
interface FakeTool {
  name: string;
  description: string;
}

/** 一个模拟会话：工具表、限制记录与子插件挂载。 */
function makeAgent(options: { id: string; visible: readonly string[]; privateBash?: boolean }) {
  const definitions = new Map<string, FakeTool>(
    options.visible.map((name) => [name, { name, description: `host ${name} description` }]),
  );
  const visible = { has: (name: string) => definitions.has(name) };
  const restrictions: string[][] = [];
  const mounted: string[] = [];
  const fibers: FakeFiber[] = [];
  if (options.privateBash === true) {
    definitions.set('bash', { name: 'bash', description: 'session private bash' });
  }
  const ctx: Record<string, unknown> = {
    tools: {
      get: (toolName: string, _scope?: object) => definitions.get(toolName),
      register: (toolName: string) => {
        if (definitions.has(toolName)) {
          throw new Error(`tool "${toolName}" is already registered in this scope`);
        }
        definitions.set(toolName, { name: toolName, description: `host ${toolName} description` });
        return () => definitions.delete(toolName);
      },
      restrict: (filter: { deny: readonly string[] }) => {
        for (const name of filter.deny) {
          if (!definitions.has(name)) throw new Error(`unknown global tool "${name}"`);
        }
        restrictions.push([...filter.deny]);
        const removed = filter.deny.map((name) => [name, definitions.get(name)!] as const);
        for (const name of filter.deny) definitions.delete(name);
        return () => {
          for (const [name, definition] of removed) definitions.set(name, definition);
        };
      },
    },
    isolate: () => ctx,
    plugin: (plugin: { apply?: (c: unknown, config?: unknown) => void }, config?: unknown) => {
      const label = String((plugin as { name?: string }).name ?? config);
      mounted.push(label);
      const fiber = fiberOf(() => plugin.apply?.(ctx, config));
      fibers.push(fiber);
      return fiber;
    },
  };
  const agent = { id: options.id, ctx } as unknown as AgentLike;
  return {
    agent,
    visible,
    definitions,
    restrictions,
    mounted,
    fibers,
    ctx: ctx as unknown as AgentLike['ctx'],
  };
}

/** 模拟宿主上下文：Agent 列表、事件与 effect。 */
function makeHost(agents: readonly AgentLike[]) {
  const listeners = new Map<string, Array<(...args: never[]) => unknown>>();
  const disposers: Array<() => void> = [];
  const host = {
    agents: { list: () => agents },
    logger: { messages: [] as string[], warn(message: string) {} },
    on(event: string, listener: (...args: never[]) => unknown) {
      const list = listeners.get(event) ?? [];
      list.push(listener);
      listeners.set(event, list);
      return () => {
        listeners.set(
          event,
          (listeners.get(event) ?? []).filter((item) => item !== listener),
        );
      };
    },
    effect(fn: () => () => void, _label: string) {
      disposers.push(fn());
    },
    /** 触发一次事件，等待异步监听。 */
    async emit(event: string, payload: unknown) {
      for (const listener of [...(listeners.get(event) ?? [])]) {
        await listener(payload as never);
      }
    },
    /** 卸载本行。 */
    unload() {
      for (const disposer of disposers.splice(0).reverse()) disposer();
    },
    listeners,
  };
  host.logger.warn = (message: string) => {
    host.logger.messages.push(message);
  };
  return host;
}

/** 执行器插件：模拟注册 shell 服务。 */
const EXECUTOR = { name: 'bash-native', apply: () => {} };

/** 宿主 bash 工具插件：模拟注册 bash 工具。 */
const TOOL_BASH = {
  name: 'tool-bash',
  apply: (ctx: unknown) => {
    (ctx as { tools: { register(name: string): void } }).tools.register('bash');
  },
};

/** 收集告警的依赖。 */
function deps(options: {
  platform?: NodeJS.Platform;
  probe?: EngineProbe;
  plugins?: { executor: typeof EXECUTOR; toolBash: typeof TOOL_BASH } | undefined;
  logger: { messages: string[]; warn(message: string): void };
}) {
  return {
    platform: options.platform ?? 'win32',
    probe: options.probe ?? READY,
    logger: options.logger,
    loadPlugins: async () => options.plugins,
  };
}

describe('替换判定', () => {
  it('仅 Windows 且引擎就绪时替换', () => {
    expect(unavailableWarning(FAILED)).toContain('keeping pwsh');
    expect(unavailableWarning(FAILED)).toContain('the packaged engine is missing');
    expect(unavailableWarning(FAILED)).toContain('C:/engine/rubash.exe');
  });
});

describe('applySwap', () => {
  it('非 Windows 不挂载、不告警', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(host as unknown as HostContextLike, {
      ...deps({ platform: 'linux', logger: host.logger }),
      probe: FAILED,
    });
    expect(alice.mounted).toEqual([]);
    expect(host.logger.messages).toEqual([]);
  });

  it('Windows 引擎不可用时保持 pwsh 并告警', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ probe: FAILED, logger: host.logger }),
    );
    expect(alice.mounted).toEqual([]);
    expect(alice.visible.has('pwsh')).toBe(true);
    expect(host.logger.messages).toEqual([unavailableWarning(FAILED)]);
  });

  it('宿主 bash 工具不可用时保持 pwsh 并告警', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(host as unknown as HostContextLike, deps({ logger: host.logger }));
    expect(alice.mounted).toEqual([]);
    expect(host.logger.messages).toEqual([HOST_TOOL_WARNING]);
  });

  it('按会话可见 pwsh 替换，不区分预设；已提供 bash 的会话保持原样', async () => {
    const standard = makeAgent({ id: 'standard', visible: ['pwsh', 'read'] });
    const minimal = makeAgent({ id: 'minimal', visible: ['bash', 'read'] });
    const host = makeHost([standard.agent, minimal.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    expect(standard.mounted).toEqual(['bash-native', 'tool-bash']);
    expect(standard.visible.has('pwsh')).toBe(false);
    expect(standard.visible.has('bash')).toBe(true);
    expect(standard.restrictions).toEqual([[PWSH_TOOL]]);
    expect(standard.definitions.get('bash')?.description).toBe(BASH_DESCRIPTION);
    expect(minimal.mounted).toEqual([]);
    expect(minimal.restrictions).toEqual([]);
  });

  it('已挂载的会话不重复挂载，只隐藏一次 pwsh', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    await host.emit('tools/change', undefined);
    expect(alice.mounted).toEqual(['bash-native', 'tool-bash']);
    expect(alice.restrictions).toEqual([[PWSH_TOOL]]);
  });

  it('并发触发只挂载一次', async () => {
    const slow = {
      name: 'bash-native',
      apply: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
      },
    };
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: slow as never, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    const late = makeAgent({ id: 'late', visible: ['pwsh'] });
    (host.agents as { list(): readonly AgentLike[] }).list = () => [late.agent];
    await Promise.all([
      host.emit('agent/created', { agent: late.agent }),
      host.emit('tools/change', undefined),
    ]);
    expect(late.mounted).toEqual(['bash-native', 'tool-bash']);
    expect(late.restrictions).toEqual([[PWSH_TOOL]]);
    expect(host.logger.messages).toEqual([]);
  });

  it('新建会话在 agent/created 时替换', async () => {
    const host = makeHost([]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    const late = makeAgent({ id: 'late', visible: ['pwsh'] });
    await host.emit('agent/created', { agent: late.agent });
    expect(late.visible.has('pwsh')).toBe(false);
    expect(late.visible.has('bash')).toBe(true);
  });

  it('tools/change 补挂已存在但未挂载的会话', async () => {
    const host = makeHost([]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    const late = makeAgent({ id: 'late', visible: ['pwsh'] });
    (host.agents as { list(): readonly AgentLike[] }).list = () => [late.agent];
    await host.emit('tools/change', undefined);
    expect(late.visible.has('bash')).toBe(true);
  });

  it('停用本行时解除隐藏并卸载子插件', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    expect(alice.visible.has('pwsh')).toBe(false);
    host.unload();
    expect(alice.visible.has('pwsh')).toBe(true);
    expect(alice.fibers.every((fiber) => fiber.disposed)).toBe(true);
    expect(host.logger.messages).toEqual([]);
  });

  it('会话释放时回退该会话的替换', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    await host.emit('agent/disposed', { agent: alice.agent });
    expect(alice.visible.has('pwsh')).toBe(true);
    expect(alice.fibers.every((fiber) => fiber.disposed)).toBe(true);
  });

  it('会话已有私有 bash 时保留 pwsh 并告警，不阻断会话', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'], privateBash: true });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    expect(alice.visible.has('pwsh')).toBe(true);
    expect(alice.definitions.get('bash')?.description).toBe('session private bash');
    expect(host.logger.messages).toHaveLength(1);
    expect(host.logger.messages[0]).toContain('alice');
    expect(alice.definitions.get('bash')?.description).toBe('session private bash');
    expect(alice.fibers.every((fiber) => fiber.disposed)).toBe(true);
  });

  it('执行器挂载失败时保持 pwsh 并告警', async () => {
    const broken = {
      name: 'bash-native',
      apply: () => {
        throw new Error('engine missing');
      },
    };
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: broken as never, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    expect(alice.visible.has('pwsh')).toBe(true);
    expect(host.logger.messages).toHaveLength(1);
  });
});

describe('宿主插件解析', () => {
  it('接受函数插件与默认导出', () => {
    expect(pluginOf({ apply: () => {} })).toBeDefined();
    expect(pluginOf({ default: class {} })).toBeDefined();
    expect(pluginOf({ default: { apply: () => {} } })).toBeDefined();
    expect(pluginOf({ name: 'x' })).toBeUndefined();
    expect(pluginOf(undefined)).toBeUndefined();
  });

  it('执行器配置与旧简洁模式一致', () => {
    expect(EXECUTOR_CONFIG).toEqual({
      confine: true,
      requireEngineOnLoad: false,
      promptSection: false,
    });
  });
});
