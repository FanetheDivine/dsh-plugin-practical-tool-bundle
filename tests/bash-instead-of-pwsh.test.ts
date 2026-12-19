// 替换行测试：沙箱模式与平台判定、GitBashExecutor 命令包装、系统提示词去重、报错提示装饰与动态切换竞态。
import { describe, expect, it, vi } from 'vitest';

import {
  HOST_PLUGINS_WARNING,
  isSandboxModeEligible,
  PWSH_TOOL,
  shouldSwap,
  unavailableWarning,
} from '../src/bash-instead-of-pwsh/compose.ts';
import {
  appendGitBashHint,
  BASH_DESCRIPTION,
  type BashToolDefinitionLike,
  decorateBashTool,
  decorateErrorWithGitBashHint,
  GIT_BASH_ERROR_HINT,
  shouldAttachGitBashHint,
} from '../src/bash-instead-of-pwsh/description.ts';
import { createGitBashExecutor } from '../src/bash-instead-of-pwsh/executor.ts';
import { localBashExecutorOf, pluginOf } from '../src/bash-instead-of-pwsh/host-plugins.ts';
import {
  type AgentLike,
  applySwap,
  type HostContextLike,
  resolveSessionSandboxMode,
  type SandboxPolicyLike,
} from '../src/bash-instead-of-pwsh/index.ts';
import type { GitBashProbe } from '../src/bash-instead-of-pwsh/probe.ts';
import {
  BASH_PROMPT_SECTION,
  type PromptPresentationLike,
  suppressBashExitGuidance,
} from '../src/bash-instead-of-pwsh/prompt.ts';

/** 就绪探针。 */
const READY: GitBashProbe = {
  ready: true,
  bashPath: 'C:\\Program Files\\Git\\bin\\bash.exe',
  source: 'registry',
  version: 'GNU bash, version 5.2.37(1)-release (x86_64-pc-msys)',
};

/** 失败探针。 */
const FAILED: GitBashProbe = {
  ready: false,
  bashPath: 'C:\\Program Files\\Git\\bin\\bash.exe',
  reason: 'Git Bash executable does not exist',
};

/** 显式异步栅栏：用于确定性控制并发与竞态时序，避免真实延时。 */
function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** 一个可观察的 fiber：可 await，可释放。 */
interface FakeFiber extends Promise<void> {
  disposed: boolean;
  dispose(): void;
}

/** 造一个 fiber；等待异步工作完成，释放时执行传入的清理函数。 */
function fiberOf(work: () => unknown, cleanups: Array<() => void> = []): FakeFiber {
  let disposed = false;
  const promise = Promise.resolve()
    .then(work)
    .then(() => undefined) as FakeFiber;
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

/** 一个工具定义：建模测试用到的字段。 */
interface FakeTool {
  name: string;
  description: string;
  output?: {
    render?: (args: unknown, value: unknown) => Array<{ type: string; text: string }>;
  };
  execute?: (args: unknown, exec: { signal?: AbortSignal }) => Promise<unknown>;
}

/** 一个模拟会话：工具表、限制记录、子插件挂载与独立 session 标识。 */
function makeAgent(options: {
  id: string;
  visible: readonly string[];
  privateBash?: boolean;
  sandboxPolicy?: SandboxPolicyLike;
  omitSession?: boolean;
}) {
  const definitions = new Map<string, FakeTool>(
    options.visible.map((name) => [name, { name, description: `host ${name} description` }]),
  );
  const visible = { has: (name: string) => definitions.has(name) };
  const restrictions: string[][] = [];
  const mounted: string[] = [];
  const fibers: FakeFiber[] = [];
  const session = { id: `session-${options.id}` };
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
        const removed: Array<readonly [string, FakeTool]> = [];
        for (const name of filter.deny) {
          const def = definitions.get(name);
          if (def === undefined) throw new Error(`unknown global tool "${name}"`);
          removed.push([name, def]);
        }
        restrictions.push([...filter.deny]);
        for (const name of filter.deny) definitions.delete(name);
        return () => {
          for (const [name, definition] of removed) definitions.set(name, definition);
        };
      },
    },
    get: (service: string) => (service === 'sandboxPolicy' ? options.sandboxPolicy : undefined),
    isolate: () => ctx,
    plugin: (plugin: { apply?: (c: unknown, config?: unknown) => unknown }, config?: unknown) => {
      const label = String((plugin as { name?: string }).name ?? config);
      mounted.push(label);
      const cleanups: Array<() => void> = [];
      const fiber = fiberOf(async () => {
        const cleanup = await plugin.apply?.(ctx, config);
        if (typeof cleanup === 'function') cleanups.push(cleanup as () => void);
      }, cleanups);
      fibers.push(fiber);
      return fiber;
    },
  };
  const agent = (options.omitSession
    ? { id: options.id, ctx }
    : { id: options.id, session, ctx }) as unknown as AgentLike;
  return {
    agent,
    session,
    visible,
    definitions,
    restrictions,
    mounted,
    fibers,
    ctx: ctx as unknown as AgentLike['ctx'],
  };
}

/** 模拟宿主上下文：Agent 列表、沙箱策略、事件与 effect。 */
function makeHost(
  agents: readonly AgentLike[],
  options: { sandboxPolicy?: SandboxPolicyLike } = {},
) {
  const listeners = new Map<string, Array<(...args: never[]) => unknown>>();
  const listenerOptions = new Map<string, Array<{ global?: boolean } | undefined>>();
  const disposers: Array<() => void> = [];
  const host = {
    agents: { list: () => agents },
    logger: { messages: [] as string[], warn(_message: string) {} },
    get(service: string) {
      return service === 'sandboxPolicy' ? options.sandboxPolicy : undefined;
    },
    on(event: string, listener: (...args: never[]) => unknown, opts?: { global?: boolean }) {
      const list = listeners.get(event) ?? [];
      list.push(listener);
      listeners.set(event, list);
      const optsList = listenerOptions.get(event) ?? [];
      optsList.push(opts);
      listenerOptions.set(event, optsList);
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
    async emit(event: string, ...args: unknown[]) {
      for (const listener of [...(listeners.get(event) ?? [])]) {
        await listener(...(args as never[]));
      }
    },
    /** 卸载本行。 */
    unload() {
      for (const disposer of disposers.splice(0).reverse()) disposer();
    },
    listeners,
    listenerOptions,
  };
  host.logger.warn = (message: string) => {
    host.logger.messages.push(message);
  };
  return host;
}

/** 构造按会话表解析沙箱模式的模拟 sandboxPolicy。 */
function makeSandboxPolicy(
  defaultMode: string,
  perSession = new Map<object, string>(),
): SandboxPolicyLike {
  return {
    resolve(request) {
      const override = request?.session === undefined ? undefined : perSession.get(request.session);
      return { mode: override ?? defaultMode };
    },
  };
}

/** 执行器插件：模拟注册 shell 服务。 */
const EXECUTOR = { name: 'git-bash-executor', apply: () => {} };

/** 宿主 bash 工具插件：模拟注册 bash 工具并在卸载时移除。 */
const TOOL_BASH = {
  name: 'tool-bash',
  apply: (ctx: unknown) => {
    return (ctx as { tools: { register(name: string): () => void } }).tools.register('bash');
  },
};

/** 宿主 `tool:bash` 段原文。 */
const BASH_SECTION_TEXT =
  'Check the [exit code: N] marker on every bash result; investigate failures before moving on.';

/** 宿主 `tool:pwsh` 段原文。 */
const PWSH_SECTION_TEXT =
  'Non-zero exits are reported as `[exit code: N]` markers; investigate failures before moving on. On Windows a killed process settles as `[exit code: 1]` without a signal marker; treat a bare exit 1 after an interruption as a termination, not a command failure.';

/** 构造含退出码两段的装配结果。 */
function makePromptAssembly(): PromptPresentationLike {
  return {
    sections: [
      { name: 'persona', text: 'identity' },
      { name: BASH_PROMPT_SECTION, text: BASH_SECTION_TEXT, interpolate: false },
      { name: 'tool:pwsh', text: PWSH_SECTION_TEXT },
      { name: 'product', text: 'product' },
    ],
    contexts: [{ name: 'cwd', text: 'x' }],
    variables: { model: 'mock' },
  };
}

/** 直接调用测试宿主上注册的装配瀑布监听。 */
async function runAssemble(
  host: { listeners: Map<string, Array<(...args: never[]) => unknown>> },
  assembly: PromptPresentationLike,
  agent?: AgentLike,
): Promise<PromptPresentationLike> {
  const listeners = [...(host.listeners.get('system-prompt/assemble') ?? [])];
  const dispatch = async (index: number): Promise<PromptPresentationLike> => {
    if (index >= listeners.length) return assembly;
    const listener = listeners[index] as unknown as (
      value: PromptPresentationLike,
      context: { readonly agent?: AgentLike },
      next: () => Promise<PromptPresentationLike>,
    ) => Promise<PromptPresentationLike>;
    return listener(assembly, agent === undefined ? {} : { agent }, () => dispatch(index + 1));
  };
  return dispatch(0);
}

/** 收集告警的依赖。 */
function deps(options: {
  platform?: NodeJS.Platform;
  probe?: GitBashProbe;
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

describe('沙箱分流判定、执行器包装与宿主导出解析', () => {
  it('shouldSwap 仅在 win32 且探针就绪时返回 true', () => {
    expect(shouldSwap({ platform: 'win32', engineReady: true })).toBe(true);
    expect(shouldSwap({ platform: 'win32', engineReady: false })).toBe(false);
    expect(shouldSwap({ platform: 'linux', engineReady: true })).toBe(false);
    expect(shouldSwap({ platform: 'darwin', engineReady: true })).toBe(false);
  });

  it('isSandboxModeEligible 仅放行 danger-full-access 与 undefined，其余模式均拒绝', () => {
    expect(isSandboxModeEligible('danger-full-access')).toBe(true);
    expect(isSandboxModeEligible(undefined)).toBe(true);
    expect(isSandboxModeEligible('workspace-write')).toBe(false);
    expect(isSandboxModeEligible('read-only')).toBe(false);
    expect(isSandboxModeEligible('')).toBe(false);
    expect(isSandboxModeEligible('custom-mode')).toBe(false);
  });

  it('unavailableWarning 拼接失败原因与可选路径，缺省原因时回退 unknown reason', () => {
    const withPath = unavailableWarning(FAILED);
    expect(withPath).toContain('keeping pwsh');
    expect(withPath).toContain('Git Bash executable does not exist');
    expect(withPath).toContain('(path: C:\\Program Files\\Git\\bin\\bash.exe)');

    const withoutPath = unavailableWarning({ ready: false, reason: 'not found' });
    expect(withoutPath).toContain('not found');
    expect(withoutPath).not.toContain('(path:');

    const withoutReason = unavailableWarning({ ready: false });
    expect(withoutReason).toContain('unknown reason');
  });

  it('resolveSessionSandboxMode 优先读取会话级服务、支持无 session 并在异常时按受限模式降级', () => {
    const hostPolicy = makeSandboxPolicy('workspace-write');
    const agentPolicy = makeSandboxPolicy('danger-full-access');
    const withOwn = makeAgent({ id: 'a', visible: ['pwsh'], sandboxPolicy: agentPolicy });
    const host = makeHost([withOwn.agent], { sandboxPolicy: hostPolicy });
    expect(resolveSessionSandboxMode(host as unknown as HostContextLike, withOwn.agent)).toBe(
      'danger-full-access',
    );

    const resolveSpy = vi.fn(() => ({ mode: 'read-only' }));
    const noSession = makeAgent({
      id: 'b',
      visible: ['pwsh'],
      omitSession: true,
      sandboxPolicy: { resolve: resolveSpy },
    });
    expect(resolveSessionSandboxMode(host as unknown as HostContextLike, noSession.agent)).toBe(
      'read-only',
    );
    expect(resolveSpy).toHaveBeenCalledWith();

    const noPolicyHost = makeHost([]);
    const plain = makeAgent({ id: 'c', visible: ['pwsh'] });
    expect(
      resolveSessionSandboxMode(noPolicyHost as unknown as HostContextLike, plain.agent),
    ).toBeUndefined();

    // resolve 抛出异常时按受限处理，宁可保留 pwsh 也不突破文件沙箱
    const broken = makeAgent({
      id: 'd',
      visible: ['pwsh'],
      sandboxPolicy: {
        resolve() {
          throw new Error('policy unavailable');
        },
      },
    });
    expect(resolveSessionSandboxMode(host as unknown as HostContextLike, broken.agent)).toBe(
      'read-only',
    );
  });

  it('createGitBashExecutor 继承静态配置、默认回退 inject 并以 [bashPath, -c, command] 转发各类命令', async () => {
    const executeArgv = vi.fn(async (spec: { command: string }, argv: readonly string[]) => ({
      spec,
      argv,
    }));
    class FakeLocalBashExecutor {
      static readonly inject = ['subprocess', 'custom'];
      static readonly Config = { schema: true };
      executeArgv = executeArgv;
    }

    const bashPath = 'C:\\Program Files\\Git\\bin\\bash.exe';
    const GitBashExecutor = createGitBashExecutor(FakeLocalBashExecutor, bashPath);
    expect(GitBashExecutor.inject).toEqual(['subprocess', 'custom']);
    expect(GitBashExecutor.Config).toBe(FakeLocalBashExecutor.Config);

    class MinimalBase {
      executeArgv = executeArgv;
    }
    expect(createGitBashExecutor(MinimalBase, bashPath).inject).toEqual(['subprocess']);

    const instance = new GitBashExecutor({}, {}) as unknown as {
      sandboxMode: unknown;
      execute(spec: { command: string; workdir?: string }): Promise<{
        spec: { command: string; workdir?: string };
        argv: readonly string[];
      }>;
    };
    expect(instance.sandboxMode).toBeUndefined();

    const specs = [
      { command: 'echo "hi"', workdir: 'C:\\Work Dir' },
      { command: '' },
      { command: 'MSYS_NO_PATHCONV=1 cmd //c "echo /api/v1"' },
    ];
    for (const spec of specs) {
      const res = await instance.execute(spec);
      expect(res.spec).toBe(spec);
      expect(res.argv).toEqual([bashPath, '-c', spec.command]);
    }
  });

  it('pluginOf 与 localBashExecutorOf 正确识别宿主导出形状并拒绝非法输入', () => {
    const apply = () => {};
    class FakeCtor {}
    expect(pluginOf({ apply })).toEqual({ apply });
    expect(pluginOf({ default: FakeCtor })).toBe(FakeCtor);
    expect(pluginOf({ default: { apply } })).toEqual({ apply });
    expect(pluginOf({ default: {} })).toBeUndefined();
    expect(pluginOf({})).toBeUndefined();
    expect(pluginOf(null)).toBeUndefined();
    expect(pluginOf('invalid')).toBeUndefined();

    class DefaultCtor {}
    expect(localBashExecutorOf({ LocalBashExecutor: FakeCtor, default: DefaultCtor })).toBe(
      FakeCtor,
    );
    expect(localBashExecutorOf({ default: DefaultCtor })).toBe(DefaultCtor);
    expect(localBashExecutorOf({ LocalBashExecutor: 'not-a-ctor' })).toBeUndefined();
    expect(localBashExecutorOf({})).toBeUndefined();
    expect(localBashExecutorOf(null)).toBeUndefined();
  });
});

describe('applySwap 生命周期、动态模式切换与并发竞态', () => {
  it('非 Windows 不挂载不告警；Windows 探针失败或宿主包缺失时保留 pwsh 并告警', async () => {
    const linuxAgent = makeAgent({ id: 'linux', visible: ['pwsh'] });
    const linuxHost = makeHost([linuxAgent.agent]);
    await applySwap(linuxHost as unknown as HostContextLike, {
      ...deps({ platform: 'linux', logger: linuxHost.logger }),
      probe: FAILED,
    });
    expect(linuxAgent.mounted).toEqual([]);
    expect(linuxHost.logger.messages).toEqual([]);

    const failedAgent = makeAgent({ id: 'win-fail', visible: ['pwsh'] });
    const failedHost = makeHost([failedAgent.agent]);
    await applySwap(
      failedHost as unknown as HostContextLike,
      deps({ probe: FAILED, logger: failedHost.logger }),
    );
    expect(failedAgent.mounted).toEqual([]);
    expect(failedAgent.visible.has('pwsh')).toBe(true);
    expect(failedHost.logger.messages).toEqual([unavailableWarning(FAILED)]);

    const noPkgAgent = makeAgent({ id: 'no-pkg', visible: ['pwsh'] });
    const noPkgHost = makeHost([noPkgAgent.agent]);
    await applySwap(noPkgHost as unknown as HostContextLike, deps({ logger: noPkgHost.logger }));
    expect(noPkgAgent.mounted).toEqual([]);
    expect(noPkgHost.logger.messages).toEqual([HOST_PLUGINS_WARNING]);
  });

  it('仅在 danger-full-access 或无 sandboxPolicy 会话替换为 bash；受限模式与已有 bash 保持原样', async () => {
    const modes = new Map<object, string>();
    const policy = makeSandboxPolicy('read-only', modes);
    const full = makeAgent({ id: 'full', visible: ['pwsh', 'read'] });
    const workspace = makeAgent({ id: 'ws', visible: ['pwsh', 'read'] });
    const readonly = makeAgent({ id: 'ro', visible: ['pwsh', 'read'] });
    const existingBash = makeAgent({ id: 'has-bash', visible: ['bash', 'read'] });
    modes.set(full.session, 'danger-full-access');
    modes.set(workspace.session, 'workspace-write');
    modes.set(readonly.session, 'read-only');
    modes.set(existingBash.session, 'danger-full-access');

    const host = makeHost([full.agent, workspace.agent, readonly.agent, existingBash.agent], {
      sandboxPolicy: policy,
    });
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );

    expect(full.mounted).toEqual(['git-bash-executor', 'tool-bash']);
    expect(full.visible.has('pwsh')).toBe(false);
    expect(full.visible.has('bash')).toBe(true);
    expect(full.restrictions).toEqual([[PWSH_TOOL]]);
    expect(full.definitions.get('bash')?.description).toBe(BASH_DESCRIPTION);

    expect(workspace.mounted).toEqual([]);
    expect(workspace.visible.has('pwsh')).toBe(true);
    expect(readonly.mounted).toEqual([]);
    expect(readonly.visible.has('pwsh')).toBe(true);
    expect(existingBash.mounted).toEqual([]);

    const noPolicyAgent = makeAgent({ id: 'open', visible: ['pwsh'] });
    const noPolicyHost = makeHost([noPolicyAgent.agent]);
    await applySwap(
      noPolicyHost as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: noPolicyHost.logger }),
    );
    expect(noPolicyAgent.visible.has('bash')).toBe(true);
    expect(noPolicyAgent.visible.has('pwsh')).toBe(false);
  });

  it('先隐藏 pwsh 再异步挂载 bash，挂载期间不同时暴露两个 shell 工具', async () => {
    const modes = new Map<object, string>();
    const policy = makeSandboxPolicy('danger-full-access', modes);
    const alice = makeAgent({ id: 'alice', visible: ['pwsh', 'read'] });
    modes.set(alice.session, 'danger-full-access');
    const observed: boolean[] = [];
    const executor = {
      name: 'git-bash-executor',
      apply: () => {
        observed.push(alice.visible.has('pwsh'));
      },
    };
    const toolBash = {
      name: 'tool-bash',
      apply: () => {
        observed.push(alice.visible.has('pwsh'));
      },
    };
    const host = makeHost([alice.agent], { sandboxPolicy: policy });
    await applySwap(
      host as unknown as HostContextLike,
      deps({
        plugins: { executor: executor as never, toolBash: toolBash as never },
        logger: host.logger,
      }),
    );
    expect(observed).toEqual([false, false]);
    expect(alice.visible.has('pwsh')).toBe(false);
  });

  it('监听 global session/event 的 sandbox/mode 动态切换，忽略无关事件与其他会话', async () => {
    const modes = new Map<object, string>();
    const policy = makeSandboxPolicy('workspace-write', modes);
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const bob = makeAgent({ id: 'bob', visible: ['pwsh'] });
    const host = makeHost([alice.agent, bob.agent], { sandboxPolicy: policy });

    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    expect(host.listenerOptions.get('session/event')).toEqual([{ global: true }]);

    modes.set(alice.session, 'danger-full-access');
    await host.emit('session/event', alice.session, { type: 'other/event' });
    await host.emit('session/event', undefined, { type: 'sandbox/mode' });
    expect(alice.visible.has('pwsh')).toBe(true);

    await host.emit('session/event', alice.session, {
      type: 'sandbox/mode',
      data: { mode: 'danger-full-access' },
    });
    expect(alice.visible.has('bash')).toBe(true);
    expect(alice.visible.has('pwsh')).toBe(false);
    expect(bob.visible.has('pwsh')).toBe(true);
    expect(bob.visible.has('bash')).toBe(false);

    modes.set(alice.session, 'workspace-write');
    await host.emit('session/event', alice.session, {
      type: 'sandbox/mode',
      data: { mode: 'workspace-write' },
    });
    expect(alice.visible.has('pwsh')).toBe(true);
    expect(alice.visible.has('bash')).toBe(false);
    expect(alice.fibers.every((f) => f.disposed)).toBe(true);
  });

  it('通过显式 Deferred 栅栏验证异步挂载中途切回受限模式时自动回滚恢复 pwsh', async () => {
    const modes = new Map<object, string>();
    const policy = makeSandboxPolicy('danger-full-access', modes);
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    modes.set(alice.session, 'danger-full-access');

    const started = createDeferred<void>();
    const gate = createDeferred<void>();
    const slowExecutor = {
      name: 'git-bash-executor',
      apply: async () => {
        started.resolve();
        await gate.promise;
      },
    };
    const host = makeHost([alice.agent], { sandboxPolicy: policy });
    const applying = applySwap(
      host as unknown as HostContextLike,
      deps({
        plugins: { executor: slowExecutor as never, toolBash: TOOL_BASH },
        logger: host.logger,
      }),
    );

    await started.promise;
    // 挂载挂起在栅栏期间，会话权限切回受限模式
    modes.set(alice.session, 'read-only');
    gate.resolve();
    await applying;

    expect(alice.visible.has('pwsh')).toBe(true);
    expect(alice.visible.has('bash')).toBe(false);
    expect(alice.fibers.every((f) => f.disposed)).toBe(true);
  });

  it('通过显式 Deferred 栅栏验证并发触发只挂载一次，且新建会话在 agent/created 立即替换', async () => {
    const started = createDeferred<void>();
    const gate = createDeferred<void>();
    const slowExecutor = {
      name: 'git-bash-executor',
      apply: async () => {
        started.resolve();
        await gate.promise;
      },
    };
    const host = makeHost([]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({
        plugins: { executor: slowExecutor as never, toolBash: TOOL_BASH },
        logger: host.logger,
      }),
    );

    const late = makeAgent({ id: 'late', visible: ['pwsh'] });
    (host.agents as { list(): readonly AgentLike[] }).list = () => [late.agent];

    const createdTask = host.emit('agent/created', { agent: late.agent });
    await started.promise;
    // 首次挂载挂起在栅栏期间并发触发 tools/change，验证去重不会二次挂载
    const toolsTask = host.emit('tools/change', undefined);
    await Promise.resolve();
    expect(late.mounted).toEqual(['git-bash-executor', 'tool-bash']);

    gate.resolve();
    await Promise.all([createdTask, toolsTask]);
    expect(late.mounted).toEqual(['git-bash-executor', 'tool-bash']);
    expect(late.restrictions).toEqual([[PWSH_TOOL]]);
    expect(host.logger.messages).toEqual([]);
  });

  it('停用本行或会话销毁时解除隐藏并卸载子插件；同轮 tools/change 合批且挂载失败回滚', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const bob = makeAgent({ id: 'bob', visible: ['pwsh'] });
    const host = makeHost([alice.agent, bob.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    expect(alice.visible.has('bash')).toBe(true);
    expect(bob.visible.has('bash')).toBe(true);

    await host.emit('agent/disposed', { agent: alice.agent });
    expect(alice.visible.has('pwsh')).toBe(true);
    expect(alice.fibers.every((f) => f.disposed)).toBe(true);
    expect(bob.visible.has('bash')).toBe(true);

    host.unload();
    expect(bob.visible.has('pwsh')).toBe(true);
    expect(bob.fibers.every((f) => f.disposed)).toBe(true);

    const batchAgent = makeAgent({ id: 'batch', visible: ['pwsh'] });
    const resolve = vi.fn(() => ({ mode: 'read-only' }));
    const batchHost = makeHost([batchAgent.agent], { sandboxPolicy: { resolve } });
    await applySwap(
      batchHost as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: batchHost.logger }),
    );
    const baseline = resolve.mock.calls.length;
    await Promise.all([
      batchHost.emit('tools/change', undefined),
      batchHost.emit('tools/change', undefined),
    ]);
    await Promise.resolve();
    expect(resolve.mock.calls.length).toBe(baseline + 1);
    batchHost.unload();

    const conflictAgent = makeAgent({ id: 'conflict', visible: ['pwsh'], privateBash: true });
    const conflictHost = makeHost([conflictAgent.agent]);
    await applySwap(
      conflictHost as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: conflictHost.logger }),
    );
    expect(conflictAgent.visible.has('pwsh')).toBe(true);
    expect(conflictAgent.fibers.every((f) => f.disposed)).toBe(true);
    expect(conflictHost.logger.messages).toHaveLength(1);
    expect(conflictHost.logger.messages[0]).toContain('keeping pwsh');
  });
});

describe('系统提示词退出码段去重', () => {
  it('suppressBashExitGuidance 置空所有 tool:bash 段、保留其余字段与不可变性，无匹配时返回原引用', () => {
    const assembly = makePromptAssembly();
    const result = suppressBashExitGuidance(assembly);
    expect(result).not.toBe(assembly);
    expect(result.sections.find((section) => section.name === BASH_PROMPT_SECTION)).toMatchObject({
      text: '',
      interpolate: false,
    });
    expect(result.sections.find((section) => section.name === 'tool:pwsh')?.text).toBe(
      PWSH_SECTION_TEXT,
    );
    expect(result.contexts).toBe(assembly.contexts);
    expect(result.variables).toBe(assembly.variables);
    expect(assembly.sections[1].text).toBe(BASH_SECTION_TEXT);
    expect(suppressBashExitGuidance(result)).toEqual(result);

    const multiple: PromptPresentationLike = {
      sections: [
        { name: BASH_PROMPT_SECTION, text: 'first' },
        { name: 'tool:pwsh', text: PWSH_SECTION_TEXT },
        { name: BASH_PROMPT_SECTION, text: 'second' },
      ],
    };
    const blanked = suppressBashExitGuidance(multiple);
    expect(blanked.sections.map((s) => s.text)).toEqual(['', PWSH_SECTION_TEXT, '']);

    const noBash: PromptPresentationLike = {
      sections: [{ name: 'tool:pwsh', text: PWSH_SECTION_TEXT }],
    };
    expect(suppressBashExitGuidance(noBash)).toBe(noBash);
    const empty: PromptPresentationLike = { sections: [] };
    expect(suppressBashExitGuidance(empty)).toBe(empty);
  });

  it('仅对已替换会话置空 tool:bash，在切回受限模式、销毁会话或卸载插件后恢复原文', async () => {
    const modes = new Map<object, string>();
    const policy = makeSandboxPolicy('danger-full-access', modes);
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const bob = makeAgent({ id: 'bob', visible: ['pwsh'] });
    modes.set(alice.session, 'danger-full-access');
    modes.set(bob.session, 'workspace-write');

    const host = makeHost([alice.agent, bob.agent], { sandboxPolicy: policy });
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    const assembly = makePromptAssembly();

    expect((await runAssemble(host, assembly, alice.agent)).sections[1].text).toBe('');
    expect(await runAssemble(host, assembly, bob.agent)).toBe(assembly);
    expect(await runAssemble(host, assembly)).toBe(assembly);

    modes.set(alice.session, 'workspace-write');
    await host.emit('session/event', alice.session, { type: 'sandbox/mode' });
    expect((await runAssemble(host, assembly, alice.agent)).sections[1].text).toBe(
      BASH_SECTION_TEXT,
    );
    modes.set(alice.session, 'danger-full-access');
    await host.emit('session/event', alice.session, { type: 'sandbox/mode' });
    expect((await runAssemble(host, assembly, alice.agent)).sections[1].text).toBe('');

    await host.emit('agent/disposed', { agent: alice.agent });
    expect((await runAssemble(host, assembly, alice.agent)).sections[1].text).toBe(
      BASH_SECTION_TEXT,
    );

    host.unload();
    expect(host.listeners.get('system-prompt/assemble')).toEqual([]);
  });
});

describe('Git Bash 报错排查提示与工具装饰', () => {
  it('appendGitBashHint 处理空串、普通输出、尾部退出码/信号/超时标记并保持幂等', () => {
    expect(appendGitBashHint('')).toBe(GIT_BASH_ERROR_HINT);
    expect(appendGitBashHint('plain error')).toBe(`plain error\n${GIT_BASH_ERROR_HINT}`);
    expect(appendGitBashHint('plain error\n')).toBe(`plain error\n${GIT_BASH_ERROR_HINT}`);

    const withExit = appendGitBashHint('[stderr]\nbad flag\n[exit code: 2]');
    expect(withExit).toBe(`[stderr]\nbad flag\n${GIT_BASH_ERROR_HINT}\n[exit code: 2]`);
    expect(/\n\[exit code: (\d+)\]$/.exec(withExit)?.[1]).toBe('2');

    expect(appendGitBashHint('\n[exit code: 1]')).toBe(`${GIT_BASH_ERROR_HINT}\n[exit code: 1]`);

    const withSignal = appendGitBashHint('partial output\n[killed by signal: SIGTERM]');
    expect(withSignal).toBe(`partial output\n${GIT_BASH_ERROR_HINT}\n[killed by signal: SIGTERM]`);
    expect(/\n\[killed by signal: ([^\]\n]+)\]$/.exec(withSignal)?.[1]).toBe('SIGTERM');

    const timeoutOnly = appendGitBashHint('(no output)\n[timed out after 5000ms]');
    expect(timeoutOnly).toBe(`(no output)\n[timed out after 5000ms]\n${GIT_BASH_ERROR_HINT}`);

    expect(appendGitBashHint(withExit)).toBe(withExit);
  });

  it('shouldAttachGitBashHint 覆盖非零退出码、信号、超时、正常退出、主动中止与非法/非前景值', () => {
    expect(
      shouldAttachGitBashHint({
        kind: 'foreground',
        exitCode: 1,
        signal: null,
        timedOut: false,
        aborted: false,
      }),
    ).toBe(true);
    expect(
      shouldAttachGitBashHint({
        kind: 'foreground',
        exitCode: -1,
        signal: null,
        timedOut: false,
        aborted: false,
      }),
    ).toBe(true);
    expect(
      shouldAttachGitBashHint({
        kind: 'foreground',
        exitCode: null,
        signal: 'SIGKILL',
        timedOut: false,
        aborted: false,
      }),
    ).toBe(true);
    expect(
      shouldAttachGitBashHint({
        kind: 'foreground',
        exitCode: null,
        signal: null,
        timedOut: true,
        aborted: false,
      }),
    ).toBe(true);

    for (const ignored of [
      { kind: 'foreground', exitCode: 0, signal: null, timedOut: false, aborted: false },
      { kind: 'foreground', exitCode: null, signal: null, timedOut: false, aborted: false },
      { kind: 'foreground', exitCode: 1, signal: 'SIGTERM', timedOut: true, aborted: true },
      { kind: 'background', jobId: 'j1' },
      { kind: 'promoted', jobId: 'j1' },
      { kind: 'other', exitCode: 1 },
      null,
      undefined,
      'foreground',
      123,
    ]) {
      expect(shouldAttachGitBashHint(ignored)).toBe(false);
    }
  });

  it('decorateErrorWithGitBashHint 覆盖 Error/空消息/字符串/非对象错误、中止过滤与幂等', () => {
    const spawnError = Object.assign(new Error('spawn failed'), { code: 'SUBPROCESS_SPAWN' });
    const decorated = decorateErrorWithGitBashHint(spawnError);
    expect(decorated).toBe(spawnError);
    expect(spawnError.code).toBe('SUBPROCESS_SPAWN');
    expect(spawnError.message).toBe(`spawn failed\n${GIT_BASH_ERROR_HINT}`);
    expect(decorateErrorWithGitBashHint(spawnError)).toBe(spawnError);
    expect(spawnError.message).toBe(`spawn failed\n${GIT_BASH_ERROR_HINT}`);

    const emptyError = new Error('');
    decorateErrorWithGitBashHint(emptyError);
    expect(emptyError.message).toBe(`\n${GIT_BASH_ERROR_HINT}`);

    const strDecorated = decorateErrorWithGitBashHint('raw failure');
    expect(strDecorated).toBe(`raw failure\n${GIT_BASH_ERROR_HINT}`);
    expect(decorateErrorWithGitBashHint(strDecorated)).toBe(strDecorated);

    const plain = { reason: 'unknown' };
    expect(decorateErrorWithGitBashHint(plain)).toBe(plain);
    expect(decorateErrorWithGitBashHint(null)).toBeNull();
    expect(decorateErrorWithGitBashHint(undefined)).toBeUndefined();

    const abortedController = new AbortController();
    abortedController.abort();
    const signalErr = new Error('cancelled');
    expect(decorateErrorWithGitBashHint(signalErr, abortedController.signal)).toBe(signalErr);
    expect(signalErr.message).toBe('cancelled');

    const codeAbort = Object.assign(new Error('aborted'), { code: 'TOOL_ABORTED' });
    expect(decorateErrorWithGitBashHint(codeAbort)).toBe(codeAbort);
    expect(codeAbort.message).toBe('aborted');

    const domAbort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    expect(decorateErrorWithGitBashHint(domAbort)).toBe(domAbort);
    expect(domAbort.message).toBe('aborted');
  });

  it('decorateBashTool 处理空值、非字符串描述、多块渲染边界、执行错误与重复装饰幂等', async () => {
    expect(() => decorateBashTool(undefined)).not.toThrow();

    const noDescTool: BashToolDefinitionLike = {};
    decorateBashTool(noDescTool);
    expect(noDescTool.description).toBeUndefined();

    const executeMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockRejectedValueOnce(Object.assign(new Error('spawn failed'), { code: 'SUBPROCESS_SPAWN' }))
      .mockRejectedValueOnce(
        Object.assign(new Error('tool call aborted'), { code: 'TOOL_ABORTED' }),
      );

    const firstBlock = { type: 'text', text: 'header' };
    const lastTextBlock = { type: 'text', text: '[stderr]\nnot found\n[exit code: 127]' };
    const imageBlock = { type: 'image', url: 'data:image/png;base64,AA==' };

    const tool: BashToolDefinitionLike = {
      description: 'host bash description',
      output: {
        render: (_args, value) => {
          const v = value as { exitCode?: number; kind?: string; empty?: boolean };
          if (v.empty) return [];
          if (v.kind === 'foreground' && v.exitCode !== 0) {
            return [firstBlock, lastTextBlock, imageBlock];
          }
          return [{ type: 'text', text: 'ok\n' }];
        },
      },
      execute: executeMock,
    };

    decorateBashTool(tool);
    decorateBashTool(tool);

    expect(tool.description).toBe(BASH_DESCRIPTION);

    const failedRendered = tool.output?.render?.(
      {},
      { kind: 'foreground', exitCode: 127, signal: null, timedOut: false, aborted: false },
    );
    expect(failedRendered).toEqual([
      firstBlock,
      { type: 'text', text: `[stderr]\nnot found\n${GIT_BASH_ERROR_HINT}\n[exit code: 127]` },
      imageBlock,
    ]);
    expect(lastTextBlock.text).toBe('[stderr]\nnot found\n[exit code: 127]');

    expect(tool.output?.render?.({}, { kind: 'foreground', exitCode: 1, empty: true })).toEqual([]);
    expect(
      tool.output?.render?.(
        {},
        { kind: 'foreground', exitCode: 0, signal: null, timedOut: false, aborted: false },
      ),
    ).toEqual([{ type: 'text', text: 'ok\n' }]);

    await expect(tool.execute?.({}, {})).resolves.toEqual({ ok: true });
    await expect(tool.execute?.({}, {})).rejects.toThrow(GIT_BASH_ERROR_HINT);

    try {
      await tool.execute?.({}, {});
      expect.unreachable('expected abort rejection');
    } catch (error) {
      expect((error as Error).message).toBe('tool call aborted');
      expect((error as Error).message).not.toContain(GIT_BASH_ERROR_HINT);
    }
  });
});
