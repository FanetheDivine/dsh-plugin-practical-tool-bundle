// 替换行测试：平台与本机 Git Bash 判定、GitBashExecutor、沙箱模式分流、动态切换与卸载恢复。
import { describe, expect, it, vi } from 'vitest';

import {
  HOST_PLUGINS_WARNING,
  isSandboxModeEligible,
  PWSH_TOOL,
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
    get: (service: string) => (service === 'sandboxPolicy' ? options.sandboxPolicy : undefined),
    isolate: () => ctx,
    plugin: (plugin: { apply?: (c: unknown, config?: unknown) => void }, config?: unknown) => {
      const label = String((plugin as { name?: string }).name ?? config);
      mounted.push(label);
      const cleanups: Array<() => void> = [];
      const fiber = fiberOf(() => {
        const cleanup = plugin.apply?.(ctx, config);
        if (typeof cleanup === 'function') cleanups.push(cleanup as () => void);
      }, cleanups);
      fibers.push(fiber);
      return fiber;
    },
  };
  const agent = { id: options.id, session, ctx } as unknown as AgentLike;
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

describe('替换判定与执行器构造', () => {
  it('仅 danger-full-access 或无 sandboxPolicy 允许替换', () => {
    expect(isSandboxModeEligible('danger-full-access')).toBe(true);
    expect(isSandboxModeEligible(undefined)).toBe(true);
    expect(isSandboxModeEligible('workspace-write')).toBe(false);
    expect(isSandboxModeEligible('read-only')).toBe(false);
  });

  it('告警文本包含失败原因与路径', () => {
    expect(unavailableWarning(FAILED)).toContain('keeping pwsh');
    expect(unavailableWarning(FAILED)).toContain('Git Bash executable does not exist');
    expect(unavailableWarning(FAILED)).toContain('C:\\Program Files\\Git\\bin\\bash.exe');
  });

  it('createGitBashExecutor 继承 LocalBashExecutor 并用本机 Git Bash 执行 -c 命令', async () => {
    const executeArgv = vi.fn(async (_spec: unknown, argv: readonly string[]) => ({ argv }));
    class FakeLocalBashExecutor {
      static readonly inject = ['subprocess'];
      static readonly Config = { schema: true };
      executeArgv = executeArgv;
    }

    const GitBashExecutor = createGitBashExecutor(
      FakeLocalBashExecutor,
      'C:\\Program Files\\Git\\bin\\bash.exe',
      { platform: 'win32', baseEnv: {} },
    );
    expect(GitBashExecutor.inject).toEqual(['subprocess']);
    expect(GitBashExecutor.Config).toBe(FakeLocalBashExecutor.Config);

    const instance = new GitBashExecutor({}, {}) as unknown as {
      sandboxMode: unknown;
      execute(spec: {
        command: string;
        env?: Record<string, string | undefined>;
        dshEnv?: Record<string, string | undefined>;
      }): Promise<{ argv: readonly string[] }>;
    };
    expect(instance.sandboxMode).toBeUndefined();
    const res = await instance.execute({ command: 'echo "hi"' });
    expect(res.argv).toEqual(['C:\\Program Files\\Git\\bin\\bash.exe', '-c', 'echo "hi"']);
    expect(executeArgv).toHaveBeenLastCalledWith(
      { command: 'echo "hi"', env: { LANG: 'C.UTF-8' } },
      ['C:\\Program Files\\Git\\bin\\bash.exe', '-c', 'echo "hi"'],
    );

    // 显式 env / dshEnv 已配置有效区域时不覆盖
    await instance.execute({ command: 'ls', env: { LANG: 'zh_CN.UTF-8' } });
    expect(executeArgv).toHaveBeenLastCalledWith({ command: 'ls', env: { LANG: 'zh_CN.UTF-8' } }, [
      'C:\\Program Files\\Git\\bin\\bash.exe',
      '-c',
      'ls',
    ]);
    await instance.execute({ command: 'pwd', dshEnv: { LC_ALL: 'en_US.UTF-8' } });
    expect(executeArgv).toHaveBeenLastCalledWith(
      { command: 'pwd', dshEnv: { LC_ALL: 'en_US.UTF-8' } },
      ['C:\\Program Files\\Git\\bin\\bash.exe', '-c', 'pwd'],
    );

    // 非 Windows 平台透传不动
    const LinuxExecutor = createGitBashExecutor(FakeLocalBashExecutor, '/bin/bash', {
      platform: 'linux',
      baseEnv: {},
    });
    const linuxInstance = new LinuxExecutor({}, {}) as unknown as {
      execute(spec: { command: string }): Promise<unknown>;
    };
    await linuxInstance.execute({ command: 'echo 1' });
    expect(executeArgv).toHaveBeenLastCalledWith({ command: 'echo 1' }, [
      '/bin/bash',
      '-c',
      'echo 1',
    ]);
  });

  it('pluginOf 与 localBashExecutorOf 正确识别宿主导出形状', () => {
    const apply = () => {};
    class FakeCtor {}
    expect(pluginOf({ apply })).toEqual({ apply });
    expect(pluginOf({ default: FakeCtor })).toBe(FakeCtor);
    expect(pluginOf(null)).toBeUndefined();
    expect(localBashExecutorOf({ LocalBashExecutor: FakeCtor })).toBe(FakeCtor);
    expect(localBashExecutorOf({ default: FakeCtor })).toBe(FakeCtor);
    expect(localBashExecutorOf({})).toBeUndefined();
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

  it('Windows 本机 Git Bash 不可用时保持 pwsh 并告警', async () => {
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

  it('宿主 bash 包不可用时保持 pwsh 并告警', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(host as unknown as HostContextLike, deps({ logger: host.logger }));
    expect(alice.mounted).toEqual([]);
    expect(host.logger.messages).toEqual([HOST_PLUGINS_WARNING]);
  });

  it('仅在 danger-full-access 会话替换为 bash；read-only 与 workspace-write 保留 pwsh', async () => {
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

  it('无 sandboxPolicy 服务时视为无沙箱限制并正常替换', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    expect(alice.visible.has('bash')).toBe(true);
    expect(alice.visible.has('pwsh')).toBe(false);
  });

  it('监听 global session/event 的 sandbox/mode 事件动态切换 bash 与 pwsh', async () => {
    const modes = new Map<object, string>();
    const policy = makeSandboxPolicy('workspace-write', modes);
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent], { sandboxPolicy: policy });

    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    expect(host.listenerOptions.get('session/event')).toEqual([{ global: true }]);
    expect(alice.visible.has('pwsh')).toBe(true);
    expect(alice.visible.has('bash')).toBe(false);

    // 切到 danger-full-access：挂载 Git Bash 并隐藏 pwsh
    modes.set(alice.session, 'danger-full-access');
    await host.emit('session/event', alice.session, {
      type: 'sandbox/mode',
      data: { mode: 'danger-full-access' },
    });
    expect(alice.visible.has('bash')).toBe(true);
    expect(alice.visible.has('pwsh')).toBe(false);

    // 切回 workspace-write：立即卸载 Git Bash 并恢复 pwsh
    modes.set(alice.session, 'workspace-write');
    await host.emit('session/event', alice.session, {
      type: 'sandbox/mode',
      data: { mode: 'workspace-write' },
    });
    expect(alice.visible.has('pwsh')).toBe(true);
    expect(alice.visible.has('bash')).toBe(false);
    expect(alice.fibers.every((f) => f.disposed)).toBe(true);
  });

  it('异步挂载期间若会话切回受限模式，挂载完成后自动回滚恢复 pwsh', async () => {
    const modes = new Map<object, string>();
    const policy = makeSandboxPolicy('danger-full-access', modes);
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    modes.set(alice.session, 'danger-full-access');
    const slowExecutor = {
      name: 'git-bash-executor',
      apply: async () => {
        // 模拟挂载中途权限模式切回受限
        modes.set(alice.session, 'read-only');
      },
    };
    const host = makeHost([alice.agent], { sandboxPolicy: policy });
    await applySwap(
      host as unknown as HostContextLike,
      deps({
        plugins: { executor: slowExecutor as never, toolBash: TOOL_BASH },
        logger: host.logger,
      }),
    );
    expect(alice.visible.has('pwsh')).toBe(true);
    expect(alice.visible.has('bash')).toBe(false);
    expect(alice.fibers.every((f) => f.disposed)).toBe(true);
  });

  it('并发触发只挂载一次，且新建会话在 agent/created 立即替换', async () => {
    const slow = {
      name: 'git-bash-executor',
      apply: async () => {
        await Promise.resolve();
      },
    };
    const host = makeHost([]);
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
    expect(late.mounted).toEqual(['git-bash-executor', 'tool-bash']);
    expect(late.restrictions).toEqual([[PWSH_TOOL]]);
    expect(host.logger.messages).toEqual([]);
  });

  it('停用本行或会话销毁时解除隐藏并卸载子插件', async () => {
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
  });

  it('同轮多次 tools/change 只触发一次合批同步', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const resolve = vi.fn(() => ({ mode: 'read-only' }));
    const host = makeHost([alice.agent], { sandboxPolicy: { resolve } });
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    const baseline = resolve.mock.calls.length;
    await Promise.all([host.emit('tools/change', undefined), host.emit('tools/change', undefined)]);
    await Promise.resolve();
    expect(resolve.mock.calls.length).toBe(baseline + 1);
    host.unload();
  });

  it('挂载失败时回滚已挂载 fiber 并保留 pwsh', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'], privateBash: true });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    expect(alice.visible.has('pwsh')).toBe(true);
    expect(alice.fibers.every((f) => f.disposed)).toBe(true);
    expect(host.logger.messages.length).toBe(1);
    expect(host.logger.messages[0]).toContain('keeping pwsh');
  });
});

describe('系统提示词退出码段去重', () => {
  it('置空 tool:bash 段并保留 tool:pwsh、上下文与变量', () => {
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
  });

  it('没有 tool:bash 段时原样返回', () => {
    const assembly: PromptPresentationLike = {
      sections: [{ name: 'tool:pwsh', text: PWSH_SECTION_TEXT }],
    };
    expect(suppressBashExitGuidance(assembly)).toBe(assembly);
  });

  it('替换生效的会话装配时置空 tool:bash 段，tool:pwsh 保持原文', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    expect(host.listeners.get('system-prompt/assemble')).toHaveLength(1);
    const assembly = makePromptAssembly();
    const result = await runAssemble(host, assembly, alice.agent);
    expect(result.sections.find((section) => section.name === BASH_PROMPT_SECTION)?.text).toBe('');
    expect(result.sections.find((section) => section.name === 'tool:pwsh')?.text).toBe(
      PWSH_SECTION_TEXT,
    );
  });

  it('装配上下文缺少 agent 时保持两段原文', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    const assembly = makePromptAssembly();
    expect(await runAssemble(host, assembly)).toBe(assembly);
  });

  it('重复置空保持幂等', () => {
    const once = suppressBashExitGuidance(makePromptAssembly());
    expect(suppressBashExitGuidance(once)).toEqual(once);
  });

  it('未替换的会话装配时保持两段原文', async () => {
    const modes = new Map<object, string>();
    const policy = makeSandboxPolicy('workspace-write', modes);
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    modes.set(alice.session, 'workspace-write');
    const host = makeHost([alice.agent], { sandboxPolicy: policy });
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    const assembly = makePromptAssembly();
    const result = await runAssemble(host, assembly, alice.agent);
    expect(result).toBe(assembly);
    expect(result.sections.find((section) => section.name === BASH_PROMPT_SECTION)?.text).toBe(
      BASH_SECTION_TEXT,
    );
  });

  it('会话切回受限模式与会话销毁后恢复原文', async () => {
    const modes = new Map<object, string>();
    const policy = makeSandboxPolicy('danger-full-access', modes);
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    modes.set(alice.session, 'danger-full-access');
    const host = makeHost([alice.agent], { sandboxPolicy: policy });
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    const assembly = makePromptAssembly();
    expect((await runAssemble(host, assembly, alice.agent)).sections[1].text).toBe('');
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
  });

  it('停用本行后释放 waterfalls 监听', async () => {
    const alice = makeAgent({ id: 'alice', visible: ['pwsh'] });
    const host = makeHost([alice.agent]);
    await applySwap(
      host as unknown as HostContextLike,
      deps({ plugins: { executor: EXECUTOR, toolBash: TOOL_BASH }, logger: host.logger }),
    );
    host.unload();
    expect(host.listeners.get('system-prompt/assemble')).toEqual([]);
    const assembly = makePromptAssembly();
    expect(await runAssemble(host, assembly, alice.agent)).toBe(assembly);
  });
});

describe('Git Bash 描述与报错排查提示', () => {
  it('BASH_DESCRIPTION 明确写明 Git Bash、不能通过 argv 传参与 MSYS 路径解析问题', () => {
    expect(BASH_DESCRIPTION).toContain('Git Bash');
    expect(BASH_DESCRIPTION).toContain('MSYS2');
    expect(BASH_DESCRIPTION).toMatch(/cannot be passed via separate argv/i);
    expect(BASH_DESCRIPTION).toContain('MSYS_NO_PATHCONV=1');
    expect(BASH_DESCRIPTION).toContain('workdir');
  });

  it('appendGitBashHint 在尾部 [exit code: N] 与 [killed by signal: X] 之前插入提示，保持宿主正则解析兼容', () => {
    const withExit = appendGitBashHint('[stderr]\nbad flag\n[exit code: 2]');
    expect(withExit).toBe(`[stderr]\nbad flag\n${GIT_BASH_ERROR_HINT}\n[exit code: 2]`);
    expect(/\n\[exit code: (\d+)\]$/.exec(withExit)?.[1]).toBe('2');

    const withSignal = appendGitBashHint('partial output\n[killed by signal: SIGTERM]');
    expect(withSignal).toBe(`partial output\n${GIT_BASH_ERROR_HINT}\n[killed by signal: SIGTERM]`);
    expect(/\n\[killed by signal: ([^\]\n]+)\]$/.exec(withSignal)?.[1]).toBe('SIGTERM');

    const timeoutOnly = appendGitBashHint('(no output)\n[timed out after 5000ms]');
    expect(timeoutOnly).toBe(`(no output)\n[timed out after 5000ms]\n${GIT_BASH_ERROR_HINT}`);

    // 幂等，不重复追加
    expect(appendGitBashHint(withExit)).toBe(withExit);
  });

  it('shouldAttachGitBashHint 仅对前景非零退出/信号/超时返回 true，正常退出与中止/后台返回 false', () => {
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
    expect(
      shouldAttachGitBashHint({
        kind: 'foreground',
        exitCode: 0,
        signal: null,
        timedOut: false,
        aborted: false,
      }),
    ).toBe(false);
    expect(
      shouldAttachGitBashHint({
        kind: 'foreground',
        exitCode: 1,
        signal: null,
        timedOut: false,
        aborted: true,
      }),
    ).toBe(false);
    expect(shouldAttachGitBashHint({ kind: 'background', jobId: 'j1' })).toBe(false);
    expect(shouldAttachGitBashHint({ kind: 'promoted', jobId: 'j1' })).toBe(false);
  });

  it('decorateBashTool 装饰 render 与 execute，非中止错误附带提示且重复调用幂等', async () => {
    const executeMock = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('spawn failed'), { code: 'SUBPROCESS_SPAWN' }))
      .mockRejectedValueOnce(
        Object.assign(new Error('tool call aborted'), { code: 'TOOL_ABORTED' }),
      );

    const tool: BashToolDefinitionLike = {
      description: 'host bash description',
      output: {
        render: (_args, value) => {
          const v = value as { exitCode?: number; kind?: string };
          return [
            {
              type: 'text',
              text:
                v.kind === 'foreground' && v.exitCode !== 0
                  ? `[stderr]\nnot found\n[exit code: ${String(v.exitCode)}]`
                  : 'ok\n',
            },
          ];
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
    expect(failedRendered?.[0]?.text).toBe(
      `[stderr]\nnot found\n${GIT_BASH_ERROR_HINT}\n[exit code: 127]`,
    );

    const okRendered = tool.output?.render?.(
      {},
      { kind: 'foreground', exitCode: 0, signal: null, timedOut: false, aborted: false },
    );
    expect(okRendered?.[0]?.text).toBe('ok\n');

    await expect(tool.execute?.({}, {})).rejects.toThrow(GIT_BASH_ERROR_HINT);

    // 主动中止错误不附加 Git Bash 提示
    try {
      await tool.execute?.({}, {});
      expect.unreachable('expected abort rejection');
    } catch (error) {
      expect((error as Error).message).toBe('tool call aborted');
      expect((error as Error).message).not.toContain(GIT_BASH_ERROR_HINT);
    }

    // decorateErrorWithGitBashHint 保留原错误对象并响应已中止 signal
    const abortedController = new AbortController();
    abortedController.abort();
    const err = new Error('raw');
    expect(decorateErrorWithGitBashHint(err, abortedController.signal)).toBe(err);
    expect(err.message).toBe('raw');
  });
});
