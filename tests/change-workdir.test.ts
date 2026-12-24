// change_workdir 工具测试：无变化提示、工作区复位、宽松子路径解析、初始工作区基准、越界与外指符号链接拦截、错误语义及生命周期。
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BASH_DESCRIPTION, decorateBashTool } from '../src/bash-instead-of-pwsh/description.ts';
import {
  apply,
  CHANGE_WORKDIR_CHANGED_MESSAGE,
  CHANGE_WORKDIR_RESET_MESSAGE,
  CHANGE_WORKDIR_TOOL_NAME,
  type ChangeWorkdirToolDefinition,
  type WorkingDirectoryAgentLike,
  type WorkingDirectoryServiceLike,
} from '../src/change-workdir/index.ts';
import { stripWorkdirFromDescription } from '../src/change-workdir/shell-workdir.ts';
import { apply as applySlimToolSchema } from '../src/slim-tool-schema/index.ts';
import { stripShellDescriptionGuidance } from '../src/slim-tool-schema/transform.ts';
import {
  notifyShellToolsChanged,
  releaseScopedShellShadow,
} from '../src/tool-change-coordinator.ts';
import { makeCtx } from './helpers.ts';

/** 待清理的临时测试目录列表。 */
const tempDirs: string[] = [];

/** 创建并登记临时目录，测试结束后自动清理。 */
function createTempDir(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

/** 构造模拟宿主环境与真实磁盘目录。 */
function makeWorkdirHost(workspaceDir: string) {
  const ctx = makeCtx();
  const registered = new Map<string, ChangeWorkdirToolDefinition>();
  let currentCwd = workspaceDir;
  const notices: string[] = [];
  const events: string[] = [];

  const session = {
    id: 'sess-1',
    header: { cwd: workspaceDir },
  };
  const agent: WorkingDirectoryAgentLike = {
    id: 'agent-1',
    session,
  };

  const workingDirectory: WorkingDirectoryServiceLike = {
    defaultDirectory: workspaceDir,
    get: () => currentCwd,
    set: vi.fn(async (_agent, targetPath: string) => {
      const canonical = realpathSync(targetPath);
      if (canonical !== currentCwd) {
        events.push(canonical);
        notices.push(`changed from ${currentCwd} to ${canonical}`);
        currentCwd = canonical;
      }
      return currentCwd;
    }),
  };

  Object.assign(ctx as unknown as Record<string, unknown>, {
    tools: {
      register: (def: ChangeWorkdirToolDefinition) => {
        registered.set(def.name, def);
        return () => {
          if (registered.get(def.name) === def) registered.delete(def.name);
        };
      },
    },
    agents: { list: () => [] },
    workingDirectory,
    get(service: string) {
      if (service === 'workingDirectory') return workingDirectory;
      return undefined;
    },
  });

  return {
    ctx,
    agent,
    registered,
    workingDirectory,
    currentCwd: () => currentCwd,
    setCurrentCwd: (next: string) => {
      currentCwd = next;
    },
    events,
    notices,
  };
}

/** 从模拟注册表读取 `change_workdir` 工具并断言其存在。 */
function requireTool(
  registered: ReadonlyMap<string, ChangeWorkdirToolDefinition>,
): ChangeWorkdirToolDefinition {
  const tool = registered.get(CHANGE_WORKDIR_TOOL_NAME);
  expect(tool).toBeDefined();
  if (tool === undefined) throw new Error('missing change_workdir');
  return tool;
}

describe('change_workdir 工具与路径解析', () => {
  it('注册 change_workdir 工具并在停用时自动注销', () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const host = makeWorkdirHost(ws);

    apply(host.ctx);
    const tool = host.registered.get(CHANGE_WORKDIR_TOOL_NAME);
    expect(tool).toBeDefined();
    expect(tool?.description).not.toMatch(/[()（）—–]/);
    const pathProp = (tool?.parameters.properties as { path?: { description?: string } })?.path;
    expect(pathProp?.description).not.toMatch(/[()（）—–]/);
    expect(tool?.output.schema).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['message', 'cwd', 'workspace'],
    });
    expect(
      tool?.output.render({}, { message: CHANGE_WORKDIR_CHANGED_MESSAGE, cwd: ws, workspace: ws }),
    ).toEqual([{ type: 'text', text: CHANGE_WORKDIR_CHANGED_MESSAGE }]);

    host.ctx._dispose();
    expect(host.registered.has(CHANGE_WORKDIR_TOOL_NAME)).toBe(false);
  });

  it('先绝对后相对解析多种路径风格，相对路径基于当前 workingDirectory 且目标须在 workspaceRoot 内', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const appDir = join(ws, 'packages', 'app');
    const nestedDir = join(appDir, 'src');
    const libDir = join(ws, 'packages', 'lib');
    mkdirSync(nestedDir, { recursive: true });
    mkdirSync(libDir, { recursive: true });
    const host = makeWorkdirHost(ws);
    apply(host.ctx);
    const tool = requireTool(host.registered);

    // 支持反斜杠相对路径
    const r1 = await tool.execute({ path: 'packages\\app' }, { agent: host.agent });
    expect(r1).toEqual({
      message: CHANGE_WORKDIR_CHANGED_MESSAGE,
      cwd: realpathSync(appDir),
      workspace: ws,
    });
    expect(host.currentCwd()).toBe(realpathSync(appDir));

    // 已处于 packages/app 时传入相对子路径 src，基于当前 workingDirectory 解析
    const r2 = await tool.execute({ path: './src' }, { agent: host.agent });
    expect(r2).toEqual({
      message: CHANGE_WORKDIR_CHANGED_MESSAGE,
      cwd: realpathSync(nestedDir),
      workspace: ws,
    });

    // 基于当前 workingDirectory（packages/app/src）使用 ../../lib 切到同级目录
    const r3 = await tool.execute({ path: '..\\..\\lib' }, { agent: host.agent });
    expect(r3).toEqual({
      message: CHANGE_WORKDIR_CHANGED_MESSAGE,
      cwd: realpathSync(libDir),
      workspace: ws,
    });

    // 传入 "." 保持当前子目录时返回无变化提示
    const rDot = await tool.execute({ path: '.' }, { agent: host.agent });
    expect(rDot).toEqual({
      message: `You are still in ${realpathSync(libDir)}. The workspace root is ${ws}.`,
      cwd: realpathSync(libDir),
      workspace: ws,
    });

    // 显式正斜杠绝对路径优先按绝对路径解析
    const forwardAbs = appDir.replace(/\\/g, '/');
    const r4 = await tool.execute({ path: forwardAbs }, { agent: host.agent });
    expect(r4).toEqual({
      message: CHANGE_WORKDIR_CHANGED_MESSAGE,
      cwd: realpathSync(appDir),
      workspace: ws,
    });

    // Windows 下支持 MSYS `/c/...` 风格绝对路径
    const driveMatch = /^([A-Za-z]):[\\/](.*)$/.exec(libDir);
    if (driveMatch !== null && driveMatch[1] !== undefined && driveMatch[2] !== undefined) {
      const msysPath = `/${driveMatch[1].toLowerCase()}/${driveMatch[2].replace(/\\/g, '/')}`;
      const r5 = await tool.execute({ path: msysPath }, { agent: host.agent });
      expect(r5).toEqual({
        message: CHANGE_WORKDIR_CHANGED_MESSAGE,
        cwd: realpathSync(libDir),
        workspace: ws,
      });
    }

    // 经相对路径 `../..` 或显式工作区绝对路径回到工作区根时返回 reset 文案
    const rResetRel = await tool.execute({ path: '../..' }, { agent: host.agent });
    expect(rResetRel).toEqual({
      message: CHANGE_WORKDIR_RESET_MESSAGE,
      cwd: ws,
      workspace: ws,
    });
  });

  it('仅省略、undefined、空串与空白串回到工作区根目录，并返回 reset 文案；"/" 按越界绝对路径报错', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const subDir = join(ws, 'sub');
    mkdirSync(subDir, { recursive: true });
    const host = makeWorkdirHost(ws);
    apply(host.ctx);
    const tool = requireTool(host.registered);

    for (const resetArg of [undefined, {}, { path: undefined }, { path: '' }, { path: '   ' }]) {
      host.setCurrentCwd(realpathSync(subDir));
      const res = await tool.execute(resetArg, { agent: host.agent });
      expect(res).toEqual({
        message: CHANGE_WORKDIR_RESET_MESSAGE,
        cwd: ws,
        workspace: ws,
      });
      expect(host.currentCwd()).toBe(ws);
    }

    host.setCurrentCwd(realpathSync(subDir));
    const slashRejected = await tool.execute({ path: '/' }, { agent: host.agent }).catch((e) => e);
    expect(slashRejected).toMatchObject({ code: 'INVALID_ARGS' });
    expect(String(slashRejected.message)).toContain(`The workspace root is ${ws}.`);
    expect(host.currentCwd()).toBe(realpathSync(subDir));
  });

  it('目标与当前目录一致时返回无变化提示且不产生变更事件', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const appDir = join(ws, 'packages', 'app');
    mkdirSync(appDir, { recursive: true });
    const host = makeWorkdirHost(ws);
    host.setCurrentCwd(realpathSync(appDir));
    apply(host.ctx);
    const tool = requireTool(host.registered);

    const expectedMessage = `You are still in ${realpathSync(appDir)}. The workspace root is ${ws}.`;

    for (const noopInput of [
      { path: '.' },
      { path: appDir },
      { path: appDir.replace(/\\/g, '/') },
    ]) {
      const res = await tool.execute(noopInput, { agent: host.agent });
      expect(res).toEqual({
        message: expectedMessage,
        cwd: realpathSync(appDir),
        workspace: ws,
      });
    }
    expect(host.currentCwd()).toBe(realpathSync(appDir));
    expect(host.events).toHaveLength(0);
    expect(host.notices).toHaveLength(0);

    host.setCurrentCwd(ws);
    const rootMessage = `You are still in ${ws}. The workspace root is ${ws}.`;
    for (const rootInput of [{ path: '.' }, {}, { path: '' }, { path: '   ' }]) {
      const res = await tool.execute(rootInput, { agent: host.agent });
      expect(res).toEqual({
        message: rootMessage,
        cwd: ws,
        workspace: ws,
      });
    }
    expect(host.currentCwd()).toBe(ws);
    expect(host.events).toHaveLength(0);
    expect(host.notices).toHaveLength(0);
  });

  it('会话处于 worktree 目录时仍以 session.header.cwd 为工作区边界，相对路径基于当前 worktree 解析', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const wtDir = join(ws, 'worktrees', 'feat-1');
    const wtSub = join(wtDir, 'src');
    const subDir = join(ws, 'packages', 'core');
    mkdirSync(wtSub, { recursive: true });
    mkdirSync(subDir, { recursive: true });
    const host = makeWorkdirHost(ws);
    host.setCurrentCwd(wtDir);
    apply(host.ctx);
    const tool = requireTool(host.registered);

    const r1 = await tool.execute({ path: 'src' }, { agent: host.agent });
    expect(r1).toEqual({
      message: CHANGE_WORKDIR_CHANGED_MESSAGE,
      cwd: realpathSync(wtSub),
      workspace: ws,
    });

    const r2 = await tool.execute({ path: subDir }, { agent: host.agent });
    expect(r2).toEqual({
      message: CHANGE_WORKDIR_CHANGED_MESSAGE,
      cwd: realpathSync(subDir),
      workspace: ws,
    });

    const r3 = await tool.execute({}, { agent: host.agent });
    expect(r3).toEqual({
      message: CHANGE_WORKDIR_RESET_MESSAGE,
      cwd: ws,
      workspace: ws,
    });
  });

  it('重复切换到当前所在目录不产生冗余事件或通知', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const host = makeWorkdirHost(ws);
    apply(host.ctx);
    const tool = requireTool(host.registered);

    const res = await tool.execute({}, { agent: host.agent });
    expect(res).toEqual({
      message: `You are still in ${ws}. The workspace root is ${ws}.`,
      cwd: ws,
      workspace: ws,
    });
    expect(host.events).toHaveLength(0);
    expect(host.notices).toHaveLength(0);
  });

  it('实际切换到子目录与复位到根目录仍返回原有文案并记录变更', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const subDir = join(ws, 'packages');
    mkdirSync(subDir, { recursive: true });
    const host = makeWorkdirHost(ws);
    apply(host.ctx);
    const tool = requireTool(host.registered);

    const changed = await tool.execute({ path: 'packages' }, { agent: host.agent });
    expect(changed).toEqual({
      message: CHANGE_WORKDIR_CHANGED_MESSAGE,
      cwd: realpathSync(subDir),
      workspace: ws,
    });
    expect(host.events).toEqual([realpathSync(subDir)]);

    const reset = await tool.execute({ path: '..' }, { agent: host.agent });
    expect(reset).toEqual({
      message: CHANGE_WORKDIR_RESET_MESSAGE,
      cwd: ws,
      workspace: ws,
    });
    expect(host.events).toEqual([realpathSync(subDir), ws]);
  });

  it('拒绝越界相对路径、工作区外绝对路径、普通文件、不存在目录并输出含 workspaceRoot 的错误信息', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const outside = createTempDir('dsh-cwd-out-');
    const subDir = join(ws, 'packages');
    const filePath = join(ws, 'README.md');
    mkdirSync(subDir, { recursive: true });
    writeFileSync(filePath, 'hello', 'utf8');

    const host = makeWorkdirHost(ws);
    host.setCurrentCwd(subDir);
    apply(host.ctx);
    const tool = requireTool(host.registered);

    const expectedPrefix = `The workspace root is ${ws}. New working directory must`;
    for (const invalidInput of [
      { path: '../../outside' },
      { path: 'nested/../../../outside' },
      { path: outside },
    ]) {
      const rejected = await tool.execute(invalidInput, { agent: host.agent }).catch((e) => e);
      expect(rejected).toMatchObject({ code: 'INVALID_ARGS' });
      expect(String(rejected.message)).toContain(expectedPrefix);
    }

    for (const missingInput of [{ path: '../README.md' }, { path: 'does-not-exist' }]) {
      const rejected = await tool.execute(missingInput, { agent: host.agent }).catch((e) => e);
      expect(rejected).toMatchObject({ code: 'WORKING_DIRECTORY_NOT_FOUND' });
      expect(String(rejected.message)).toContain(expectedPrefix);
    }

    await expect(tool.execute({ path: 'bad\0path' }, { agent: host.agent })).rejects.toMatchObject({
      code: 'INVALID_ARGS',
    });
    await expect(tool.execute({ path: '/' }, {})).rejects.toMatchObject({
      code: 'TOOL_CONTEXT_UNAVAILABLE',
    });
    // 所有失败调用均不得修改当前目录
    expect(host.currentCwd()).toBe(subDir);
  });

  it('工作区内符号链接或 ctx.fs.contains 判定指向工作区外时拒绝切换', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const outside = createTempDir('dsh-cwd-out-');
    const linkPath = join(ws, 'escape-link');
    let symlinkCreated = false;
    try {
      symlinkSync(outside, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
      symlinkCreated = true;
    } catch {
      symlinkCreated = false;
    }

    const host = makeWorkdirHost(ws);
    if (!symlinkCreated) {
      // 若系统策略禁用符号链接创建，使用模拟 ctx.fs 验证真实路径逃逸拦截分支。
      const fakeFs = {
        resolve: vi.fn(async (p: string) => ({ raw: p })),
        processPath: (t: unknown) => {
          const raw = (t as { raw: string }).raw;
          return raw === ws ? ws : outside;
        },
        contains: (parent: unknown, child: unknown) =>
          (parent as { raw: string }).raw === (child as { raw: string }).raw,
        stat: vi.fn(async () => ({ type: 'directory' })),
      };
      Object.assign(host.ctx as unknown as Record<string, unknown>, {
        get(service: string) {
          if (service === 'workingDirectory') return host.workingDirectory;
          if (service === 'fs') return fakeFs;
          return undefined;
        },
      });
    }

    apply(host.ctx);
    const tool = requireTool(host.registered);
    await expect(
      tool.execute({ path: 'escape-link' }, { agent: host.agent }),
    ).rejects.toMatchObject({
      code: 'INVALID_ARGS',
    });
    expect(host.currentCwd()).toBe(ws);
  });
});

interface MockShellTool {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, unknown>;
    required?: string[];
  };
  execute: (args: unknown, exec?: unknown) => Promise<unknown>;
  presentCall?: (args: unknown) => unknown;
}

/** 构造模拟的原生/PTC 多会话宿主，用于验证 `bash`/`pwsh` `workdir` 移除与三能力协调。 */
function makeShellShadowHost(options: { readonly presetModule?: string } = {}) {
  const ctx = makeCtx();
  const baseTools = new Map<string, MockShellTool>();
  const executeCalls: Array<{ name: string; args: unknown }> = [];
  const presentCalls: Array<{ name: string; args: unknown }> = [];
  const liveAgents: Array<{
    id: string;
    ctx: ReturnType<typeof makeCtx> & {
      tools: {
        get(name: string): MockShellTool | undefined;
        getRegistration(name: string): MockShellTool | undefined;
        register(def: MockShellTool): () => void;
      };
    };
    ownTools: Map<string, MockShellTool>;
  }> = [];

  const isPtc = options.presetModule !== undefined && !options.presetModule.includes('native');

  const tools = {
    get(name: string, scope?: { ownTools?: Map<string, MockShellTool> }) {
      if (isPtc) return undefined;
      return scope?.ownTools?.get(name) ?? baseTools.get(name);
    },
    getRegistration(name: string, scope?: { ownTools?: Map<string, MockShellTool> }) {
      return scope?.ownTools?.get(name) ?? baseTools.get(name);
    },
    register(def: MockShellTool) {
      baseTools.set(def.name, def);
      return () => {
        if (baseTools.get(def.name) === def) baseTools.delete(def.name);
      };
    },
  };

  const agents = { list: () => liveAgents };
  const presetModule = options.presetModule;
  const agentPresets =
    presetModule === undefined
      ? undefined
      : {
          inspectCompositions: () => [{ modules: [{ moduleName: presetModule }] }],
        };

  Object.assign(ctx as unknown as Record<string, unknown>, {
    tools,
    agents,
    agentPresets,
    workingDirectory: {
      defaultDirectory: '/ws',
      get: () => '/ws',
      set: async (_agent: unknown, p: string) => p,
    },
    get(service: string) {
      if (service === 'agentPresets') return agentPresets;
      return undefined;
    },
  });

  const makeShellTool = (name: 'bash' | 'pwsh'): MockShellTool => ({
    name,
    description:
      name === 'bash'
        ? 'Execute a bash command (`bash -c`) and return its stdout/stderr. Each call runs in a fresh shell; pass `workdir` instead of using `cd`. Managed `$DSH_*` variables. Provide `description` before `command` in the arguments.'
        : 'Execute a PowerShell command (`pwsh -Command`) and return its stdout/stderr. Each call runs in a fresh pwsh process; pass `workdir` instead of using `cd`. Paths use native Windows form. Provide `description` before `command` in the arguments.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        description: { type: 'string' },
        workdir: { type: 'string' },
        sandbox_permissions: { type: 'string' },
        justification: { type: 'string' },
      },
      required: ['command', 'description', 'workdir'],
    },
    execute: async (args) => {
      executeCalls.push({ name, args });
      return args;
    },
    presentCall: (args) => {
      presentCalls.push({ name, args });
      return args;
    },
  });

  const makeAgent = (id: string) => {
    const ownTools = new Map<string, MockShellTool>();
    const agentCtx = makeCtx();
    const scopedTools = {
      get: (name: string) => (isPtc ? undefined : (ownTools.get(name) ?? baseTools.get(name))),
      getRegistration: (name: string) => ownTools.get(name) ?? baseTools.get(name),
      register: (def: MockShellTool) => {
        if (ownTools.has(def.name)) {
          throw new Error(`tool "${def.name}" is already registered in this scope`);
        }
        ownTools.set(def.name, def);
        ctx._emit('tools/change');
        return () => {
          if (ownTools.get(def.name) === def) {
            ownTools.delete(def.name);
            ctx._emit('tools/change');
          }
        };
      },
    };
    Object.assign(agentCtx as unknown as Record<string, unknown>, { tools: scopedTools });
    const agent = {
      id,
      ownTools,
      ctx: agentCtx as ReturnType<typeof makeCtx> & { tools: typeof scopedTools },
    };
    liveAgents.push(agent);
    return agent;
  };

  return {
    ctx,
    baseTools,
    liveAgents,
    executeCalls,
    presentCalls,
    makeShellTool,
    makeAgent,
  };
}

describe('bash 与 pwsh 的 workdir 移除及多能力协调', () => {
  it('原生与 PTC 会话均移除 bash 与 pwsh 的 workdir 参数、引导语并剥离运行时入参', async () => {
    const nativeHost = makeShellShadowHost({
      presetModule: '@deepseek-ai/dsh-tool-registry-native',
    });
    nativeHost.baseTools.set('bash', nativeHost.makeShellTool('bash'));
    nativeHost.baseTools.set('pwsh', nativeHost.makeShellTool('pwsh'));
    const nativeAgent = nativeHost.makeAgent('native-1');

    apply(nativeHost.ctx);
    for (const toolName of ['bash', 'pwsh'] as const) {
      const shadowed = nativeAgent.ctx.tools.get(toolName);
      expect(shadowed?.parameters.properties.workdir).toBeUndefined();
      expect(shadowed?.parameters.properties.description).toBeDefined();
      expect(shadowed?.parameters.required).toEqual(['command', 'description']);
      expect(shadowed?.description).not.toContain('pass `workdir` instead of using `cd`');
      expect(shadowed?.description).toContain('Provide `description` before `command`');
      await shadowed?.execute({ command: 'pwd', workdir: '/outside' });
      shadowed?.presentCall?.({ command: 'pwd', workdir: '/outside' });
    }
    expect(nativeHost.executeCalls).toEqual([
      { name: 'bash', args: { command: 'pwd' } },
      { name: 'pwsh', args: { command: 'pwd' } },
    ]);
    expect(nativeHost.presentCalls).toEqual([
      { name: 'bash', args: { command: 'pwd' } },
      { name: 'pwsh', args: { command: 'pwd' } },
    ]);

    nativeHost.ctx._dispose();
    expect(nativeAgent.ctx.tools.get('bash')?.parameters.properties.workdir).toBeDefined();
    expect(nativeAgent.ctx.tools.get('pwsh')?.description).toContain(
      'pass `workdir` instead of using `cd`',
    );

    const ptcHost = makeShellShadowHost({ presetModule: '@deepseek-ai/dsh-tool-registry-ptc' });
    ptcHost.baseTools.set('bash', ptcHost.makeShellTool('bash'));
    ptcHost.baseTools.set('pwsh', ptcHost.makeShellTool('pwsh'));
    const ptcAgent = ptcHost.makeAgent('ptc-1');

    apply(ptcHost.ctx);
    applySlimToolSchema(ptcHost.ctx);
    const ptcBash = ptcAgent.ctx.tools.getRegistration('bash');
    expect(ptcBash?.parameters.properties.workdir).toBeUndefined();
    expect(ptcBash?.parameters.properties.sandbox_permissions).toBeDefined();
    expect(ptcBash?.parameters.properties.description).toBeDefined();
    expect(ptcBash?.description).not.toContain('pass `workdir`');
    expect(ptcBash?.description).toContain('Provide `description` before `command`');
  });

  it('slimToolSchema 与 changeWorkdir 任意启用或关闭顺序均可无冲突协同并精确恢复', async () => {
    const host = makeShellShadowHost({ presetModule: '@deepseek-ai/dsh-tool-registry-native' });
    host.baseTools.set('bash', host.makeShellTool('bash'));
    host.baseTools.set('pwsh', host.makeShellTool('pwsh'));
    host.baseTools.set('edit', {
      name: 'edit',
      description: 'Edit file',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' }, sandbox_permissions: { type: 'string' } },
      },
      execute: async (a) => a,
    });
    const agent = host.makeAgent('combo-1');

    const slimScope = makeCtx();
    Object.assign(slimScope as unknown as Record<string, unknown>, {
      tools: (host.ctx as unknown as { tools: unknown }).tools,
      agents: (host.ctx as unknown as { agents: unknown }).agents,
      get: (host.ctx as unknown as { get: unknown }).get,
      on: host.ctx.on.bind(host.ctx),
    });
    const workdirScope = makeCtx();
    Object.assign(workdirScope as unknown as Record<string, unknown>, {
      tools: (host.ctx as unknown as { tools: unknown }).tools,
      agents: (host.ctx as unknown as { agents: unknown }).agents,
      get: (host.ctx as unknown as { get: unknown }).get,
      on: host.ctx.on.bind(host.ctx),
    });

    applySlimToolSchema(slimScope);
    apply(workdirScope);

    const combinedBash = agent.ctx.tools.get('bash');
    expect(combinedBash?.parameters.properties.workdir).toBeUndefined();
    expect(combinedBash?.parameters.properties.description).toBeUndefined();
    expect(combinedBash?.parameters.properties.sandbox_permissions).toBeUndefined();
    expect(combinedBash?.parameters.properties.justification).toBeUndefined();
    expect(combinedBash?.parameters.required).toEqual(['command']);
    expect(combinedBash?.description).not.toContain('pass `workdir`');
    expect(combinedBash?.description).not.toContain('Provide `description` before `command`');
    expect(agent.ctx.tools.get('edit')?.parameters.properties.sandbox_permissions).toBeUndefined();

    // 运行期同时剥离 workdir 与无效 description，合法非空 description 原样透传
    await combinedBash?.execute({ command: 'ls', workdir: '/outside', description: '   ' });
    expect(host.executeCalls.at(-1)).toEqual({ name: 'bash', args: { command: 'ls' } });
    await combinedBash?.execute({ command: 'ls', workdir: '/outside', description: 'List files' });
    expect(host.executeCalls.at(-1)).toEqual({
      name: 'bash',
      args: { command: 'ls', description: 'List files' },
    });

    // 关闭 changeWorkdir 后，workdir 恢复而 slimToolSchema（含 description 裁剪）保持生效
    workdirScope._dispose();
    const slimOnlyBash = agent.ctx.tools.get('bash');
    expect(slimOnlyBash?.parameters.properties.workdir).toBeDefined();
    expect(slimOnlyBash?.parameters.properties.description).toBeUndefined();
    expect(slimOnlyBash?.parameters.properties.sandbox_permissions).toBeUndefined();
    expect(slimOnlyBash?.description).toContain('pass `workdir`');
    expect(slimOnlyBash?.description).not.toContain('Provide `description` before `command`');

    // 重新启用 changeWorkdir 后再关闭 slimToolSchema，workdir 保持移除而沙箱与 description 参数恢复
    const workdirScope2 = makeCtx();
    Object.assign(workdirScope2 as unknown as Record<string, unknown>, {
      tools: (host.ctx as unknown as { tools: unknown }).tools,
      agents: (host.ctx as unknown as { agents: unknown }).agents,
      get: (host.ctx as unknown as { get: unknown }).get,
      on: host.ctx.on.bind(host.ctx),
    });
    apply(workdirScope2);
    slimScope._dispose();
    const workdirOnlyBash = agent.ctx.tools.get('bash');
    expect(workdirOnlyBash?.parameters.properties.workdir).toBeUndefined();
    expect(workdirOnlyBash?.parameters.properties.description).toBeDefined();
    expect(workdirOnlyBash?.parameters.properties.sandbox_permissions).toBeDefined();
    expect(workdirOnlyBash?.description).toContain('Provide `description` before `command`');
    workdirScope2._dispose();
  });

  it('slimToolSchema、changeWorkdir 与 bashInsteadOfPwsh 自有层 bash 组合热切换精确生效与恢复', async () => {
    const host = makeShellShadowHost({ presetModule: '@deepseek-ai/dsh-tool-registry-native' });
    const agent = host.makeAgent('gitbash-combo');

    const slimScope = makeCtx();
    Object.assign(slimScope as unknown as Record<string, unknown>, {
      tools: (host.ctx as unknown as { tools: unknown }).tools,
      agents: (host.ctx as unknown as { agents: unknown }).agents,
      get: (host.ctx as unknown as { get: unknown }).get,
      on: host.ctx.on.bind(host.ctx),
    });
    const workdirScope = makeCtx();
    Object.assign(workdirScope as unknown as Record<string, unknown>, {
      tools: (host.ctx as unknown as { tools: unknown }).tools,
      agents: (host.ctx as unknown as { agents: unknown }).agents,
      get: (host.ctx as unknown as { get: unknown }).get,
      on: host.ctx.on.bind(host.ctx),
    });

    const ownBash = host.makeShellTool('bash');
    agent.ctx.tools.register(ownBash);
    decorateBashTool(ownBash);

    // 1. 仅开启 slimToolSchema
    applySlimToolSchema(slimScope);
    expect(ownBash.parameters.properties.description).toBeUndefined();
    expect(ownBash.parameters.properties.workdir).toBeDefined();
    expect(ownBash.description).toBe(stripShellDescriptionGuidance(BASH_DESCRIPTION));

    // 2. 再开启 changeWorkdir，叠加移除 workdir 与 description
    apply(workdirScope);
    expect(ownBash.parameters.properties.description).toBeUndefined();
    expect(ownBash.parameters.properties.workdir).toBeUndefined();
    expect(ownBash.description).toBe(
      stripShellDescriptionGuidance(stripWorkdirFromDescription(BASH_DESCRIPTION)),
    );
    await ownBash.execute({ command: 'pwd', workdir: 'C:\\temp', description: '' });
    expect(host.executeCalls.at(-1)).toEqual({ name: 'bash', args: { command: 'pwd' } });

    // 3. 关闭 slimToolSchema，仅保留 changeWorkdir
    slimScope._dispose();
    expect(ownBash.parameters.properties.description).toBeDefined();
    expect(ownBash.parameters.properties.workdir).toBeUndefined();
    expect(ownBash.description).toBe(stripWorkdirFromDescription(BASH_DESCRIPTION));

    // 4. 关闭 changeWorkdir，无损恢复至 BASH_DESCRIPTION 与全部原始参数
    workdirScope._dispose();
    expect(ownBash.description).toBe(BASH_DESCRIPTION);
    expect(ownBash.parameters.properties.description).toBeDefined();
    expect(ownBash.parameters.properties.workdir).toBeDefined();
  });

  it('bashInsteadOfPwsh 在会话自有层挂载 Git Bash 时使用可逆原地补丁清理 workdir 与描述并可精确恢复', async () => {
    const host = makeShellShadowHost({ presetModule: '@deepseek-ai/dsh-tool-registry-native' });
    const agent = host.makeAgent('gitbash-1');

    // 先启用 changeWorkdir（模拟预设层已有原生 bash/pwsh，随后被 bashInsteadOfPwsh 挂载私有 bash）
    host.baseTools.set('bash', host.makeShellTool('bash'));
    apply(host.ctx);

    // 模拟 bashInsteadOfPwsh 挂载前释放已有影子并注册私有 bash + 装饰 BASH_DESCRIPTION
    releaseScopedShellShadow(host.ctx as never, agent, 'bash');
    const ownBash = host.makeShellTool('bash');
    agent.ctx.tools.register(ownBash);
    decorateBashTool(ownBash);
    notifyShellToolsChanged(host.ctx as never, agent);

    expect(ownBash.parameters.properties.workdir).toBeUndefined();
    expect(ownBash.description).toBe(stripWorkdirFromDescription(BASH_DESCRIPTION));
    expect(ownBash.description).not.toContain('pass `workdir`');
    expect(ownBash.description).not.toContain('`workdir` takes a native Windows path');

    await ownBash.execute({ command: 'ls', workdir: 'C:\\temp' });
    expect(host.executeCalls.at(-1)).toEqual({ name: 'bash', args: { command: 'ls' } });

    // 停用 changeWorkdir 后精确恢复 BASH_DESCRIPTION、workdir 参数与原始 execute
    host.ctx._dispose();
    expect(ownBash.description).toBe(BASH_DESCRIPTION);
    expect(ownBash.parameters.properties.workdir).toBeDefined();
    await ownBash.execute({ command: 'ls', workdir: 'C:\\temp' });
    expect(host.executeCalls.at(-1)).toEqual({
      name: 'bash',
      args: { command: 'ls', workdir: 'C:\\temp' },
    });
  });

  it('真实 Cordis Proxy 未注入 agentPresets 时读取可选服务不抛异常（I-003 回归）', () => {
    const host = makeShellShadowHost();
    host.baseTools.set('bash', host.makeShellTool('bash'));
    const agent = host.makeAgent('proxy-1');

    const proxyCtx = new Proxy(host.ctx as unknown as Record<string, unknown>, {
      get(target, prop) {
        if (prop === 'agentPresets') {
          throw new Error('cannot get property "agentPresets" without inject');
        }
        return Reflect.get(target, prop);
      },
    });

    expect(() => apply(proxyCtx as never)).not.toThrow();
    expect(() => applySlimToolSchema(proxyCtx as never)).not.toThrow();
    expect(agent.ctx.tools.get('bash')?.parameters.properties.workdir).toBeUndefined();
    expect(agent.ctx.tools.get('bash')?.parameters.properties.sandbox_permissions).toBeUndefined();
    host.ctx._dispose();
  });
});
