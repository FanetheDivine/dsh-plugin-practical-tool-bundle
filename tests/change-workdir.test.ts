// change_workdir 单元测试：工作区路径解析与边界校验、工具执行契约及 bash/pwsh 的 workdir 剥离协同。
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BASH_DESCRIPTION, decorateBashTool } from '../src/bash-instead-of-pwsh/description.ts';
import {
  apply,
  CHANGE_WORKDIR_CHANGED_MESSAGE,
  CHANGE_WORKDIR_RESET_MESSAGE,
  CHANGE_WORKDIR_TOOL_NAME,
  type ChangeWorkdirToolDefinition,
  createChangeWorkdirTool,
  resolveSessionWorkspaceRoot,
  type WorkingDirectoryAgentLike,
  type WorkingDirectoryServiceLike,
} from '../src/change-workdir/index.ts';
import {
  type ChangeWorkdirFsLike,
  isWithinDirectory,
  isWorkspaceResetInput,
  resolveWorkspaceTarget,
} from '../src/change-workdir/path.ts';
import {
  buildShellShadowDefinition,
  stripWorkdirFromArgs,
  stripWorkdirFromDescription,
} from '../src/change-workdir/shell-workdir.ts';
import { apply as applySlimToolSchema } from '../src/slim-tool-schema/index.ts';
import {
  notifyShellToolsChanged,
  releaseScopedShellShadow,
} from '../src/tool-change-coordinator.ts';
import { makeCtx } from './helpers.ts';

/** 清理掉 `workdir` 引导语后的 Git Bash 工具描述预期文本。 */
const EXPECTED_CLEANED_BASH_DESCRIPTION =
  'Execute a bash command (`bash -c`) in local Windows Git Bash (MSYS2) and return its stdout/stderr. ' +
  'Each call runs in a fresh Git Bash process. ' +
  'Arguments cannot be passed via separate argv; the entire command string is parsed by Git Bash (`bash -c`), so quote and escape carefully. ' +
  'Watch out for Git Bash / MSYS2 path parsing and automatic path conversion: inside commands POSIX paths (`/c/...`) and leading-slash flags (such as `/c` or `/api/v1`) may be rewritten into Windows or Git install paths; quote paths containing spaces, and prefix `MSYS_NO_PATHCONV=1` or use double slashes (`//`) when passing literal `/` flags to Windows native executables. ' +
  'Managed `$DSH_*` variables expose current harness environment facts. ' +
  'Long output is truncated to its tail; the full output is saved to a file whose path is reported when available. ' +
  'Provide `description` before `command` in the arguments.';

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

/** 虚拟文件系统条目，用于纯内存验证路径解析与边界逻辑。 */
interface VirtualFsEntry {
  readonly canonical: string;
  readonly type: 'directory' | 'file';
}

/** 构造纯内存 `ChangeWorkdirFsLike`，按规范路径判定目录归属并记录解析入参。 */
function makeVirtualFs(options: {
  readonly entries: Readonly<Record<string, VirtualFsEntry>>;
  readonly caseInsensitive?: boolean;
}) {
  const normalize = (value: string): string => {
    const trimmed =
      value.length > 3 ? value.replace(/[/\\]+$/, '') : value.replace(/[/\\]+$/, (m) => m[0] ?? '');
    const unified = trimmed.replace(/[/\\]/g, sep);
    return options.caseInsensitive === true ? unified.toLowerCase() : unified;
  };
  const table = new Map<string, VirtualFsEntry>();
  for (const [key, entry] of Object.entries(options.entries)) {
    table.set(normalize(key), entry);
  }
  const resolvedInputs: string[] = [];

  const fs: ChangeWorkdirFsLike = {
    async resolve(input: string, opts?: { cwd?: string; signal?: AbortSignal }) {
      opts?.signal?.throwIfAborted();
      resolvedInputs.push(input);
      const direct = table.get(normalize(input));
      if (direct !== undefined) return direct;
      if (opts?.cwd !== undefined) {
        const joined = table.get(normalize(`${opts.cwd}${sep}${input}`));
        if (joined !== undefined) return joined;
      }
      throw new Error(`ENOENT: ${input}`);
    },
    processPath(target: unknown): string {
      return (target as VirtualFsEntry).canonical;
    },
    contains(parent: unknown, child: unknown): boolean {
      const parentPath = normalize((parent as VirtualFsEntry).canonical);
      const childPath = normalize((child as VirtualFsEntry).canonical);
      return childPath === parentPath || childPath.startsWith(`${parentPath}${sep}`);
    },
    async stat(target: unknown, signal?: AbortSignal) {
      signal?.throwIfAborted();
      return { type: (target as VirtualFsEntry).type };
    },
  };

  return { fs, resolvedInputs };
}

/** 构造带最小工作目录服务的宿主环境。 */
function makeWorkdirHost(workspaceDir: string) {
  const ctx = makeCtx();
  const registered = new Map<string, ChangeWorkdirToolDefinition>();
  let currentCwd = workspaceDir;
  const setMock = vi.fn(async (_agent: WorkingDirectoryAgentLike, targetPath: string) => {
    currentCwd = targetPath;
    return currentCwd;
  });

  const agent: WorkingDirectoryAgentLike = {
    id: 'agent-1',
    session: {
      id: 'sess-1',
      header: { cwd: workspaceDir },
    },
  };

  const workingDirectory: WorkingDirectoryServiceLike = {
    defaultDirectory: workspaceDir,
    get: () => currentCwd,
    set: setMock,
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
    setMock,
    currentCwd: () => currentCwd,
    setCurrentCwd: (next: string) => {
      currentCwd = next;
    },
  };
}

/** 模拟 shell 工具定义结构。 */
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

/** 构造模拟的原生/PTC 多会话宿主，用于验证 `bash`/`pwsh` 的 `workdir` 移除与协调。 */
function makeShellShadowHost(options: { readonly presetModule?: string } = {}) {
  const ctx = makeCtx();
  const baseTools = new Map<string, MockShellTool>();
  const executeCalls: Array<{ name: string; args: unknown }> = [];
  const presentCalls: Array<{ name: string; args: unknown }> = [];
  const liveAgents: Array<{
    id: string;
    ctx: ReturnType<typeof makeCtx> & {
      tools: {
        get(toolName: string): MockShellTool | undefined;
        registered(toolName: string): MockShellTool | undefined;
        register(def: MockShellTool): () => void;
      };
    };
    ownTools: Map<string, MockShellTool>;
  }> = [];

  const isPtc = options.presetModule !== undefined && !options.presetModule.includes('native');

  const tools = {
    get(toolName: string, scope?: { ownTools?: Map<string, MockShellTool> }) {
      if (isPtc) return undefined;
      return scope?.ownTools?.get(toolName) ?? baseTools.get(toolName);
    },
    registered(toolName: string, scope?: { ownTools?: Map<string, MockShellTool> }) {
      return scope?.ownTools?.get(toolName) ?? baseTools.get(toolName);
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

  const makeShellTool = (toolName: 'bash' | 'pwsh'): MockShellTool => ({
    name: toolName,
    description:
      toolName === 'bash'
        ? 'Execute a bash command (`bash -c`) and return its stdout/stderr. Each call runs in a fresh shell; pass `workdir` instead of using `cd`. Managed `$DSH_*` variables.'
        : 'Execute a PowerShell command (`pwsh -Command`) and return its stdout/stderr. Each call runs in a fresh pwsh process; pass `workdir` instead of using `cd`. Paths use native Windows form.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        workdir: { type: 'string' },
        sandbox_permissions: { type: 'string' },
        justification: { type: 'string' },
      },
      required: ['command', 'workdir'],
    },
    execute: async (args) => {
      executeCalls.push({ name: toolName, args });
      return args;
    },
    presentCall: (args) => {
      presentCalls.push({ name: toolName, args });
      return args;
    },
  });

  const makeAgent = (id: string) => {
    const ownTools = new Map<string, MockShellTool>();
    const agentCtx = makeCtx();
    const scopedTools = {
      get: (toolName: string) =>
        isPtc ? undefined : (ownTools.get(toolName) ?? baseTools.get(toolName)),
      registered: (toolName: string) => ownTools.get(toolName) ?? baseTools.get(toolName),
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

describe('path.ts 纯函数边界与路径归属校验', () => {
  it('isWorkspaceResetInput 仅将空串判定为复位输入', () => {
    expect(isWorkspaceResetInput('')).toBe(true);
    for (const input of [' ', '/', '.', '..', 'sub']) {
      expect(isWorkspaceResetInput(input)).toBe(false);
    }
  });

  it('isWithinDirectory 校验自身、子目录、尾斜杠、同前缀兄弟目录与父目录越界', () => {
    const root = resolve(sep, 'workspace', 'repo');
    expect(isWithinDirectory(root, root)).toBe(true);
    expect(isWithinDirectory(`${root}${sep}`, root)).toBe(true);
    expect(isWithinDirectory(root, `${root}${sep}`)).toBe(true);
    expect(isWithinDirectory(root, join(root, 'packages', 'app'))).toBe(true);
    expect(isWithinDirectory(root, `${join(root, 'packages')}${sep}`)).toBe(true);

    // 同前缀兄弟目录与上级目录均属于越界
    expect(isWithinDirectory(root, `${root}-other`)).toBe(false);
    expect(isWithinDirectory(root, `${root}2`)).toBe(false);
    expect(isWithinDirectory(root, resolve(sep, 'workspace'))).toBe(false);
    expect(isWithinDirectory(root, resolve(sep, 'other'))).toBe(false);
  });

  it('resolveWorkspaceTarget 经虚拟 fs 确定性验证 MSYS /c/...、Windows 盘符大小写、尾斜杠与符号链接逃逸', async () => {
    const winDriveRoot = `C:${sep}`;
    const winRoot = `C:${sep}Ws`;
    const winLib = `C:${sep}Ws${sep}packages${sep}lib`;
    const winOutside = `C:${sep}Outside`;
    const otherDrive = `D:${sep}Other`;
    const escapeLink = `C:${sep}Ws${sep}escape-link`;

    const { fs, resolvedInputs } = makeVirtualFs({
      caseInsensitive: true,
      entries: {
        [winDriveRoot]: { canonical: winDriveRoot, type: 'directory' },
        [winRoot]: { canonical: winRoot, type: 'directory' },
        [winLib]: { canonical: winLib, type: 'directory' },
        [winOutside]: { canonical: winOutside, type: 'directory' },
        [otherDrive]: { canonical: otherDrive, type: 'directory' },
        [escapeLink]: { canonical: winOutside, type: 'directory' },
      },
    });

    // MSYS 小写盘符、大写盘符与尾斜杠
    await expect(resolveWorkspaceTarget('/c/ws/packages/lib', winRoot, { fs })).resolves.toEqual({
      targetPath: winLib,
      workspacePath: winRoot,
    });
    expect(resolvedInputs).toContain(`C:${sep}ws${sep}packages${sep}lib`);

    await expect(resolveWorkspaceTarget('/C/Ws/packages/lib/', winRoot, { fs })).resolves.toEqual({
      targetPath: winLib,
      workspacePath: winRoot,
    });

    // 盘符与目录大小写差异
    await expect(resolveWorkspaceTarget('c:/ws/packages/lib', winRoot, { fs })).resolves.toEqual({
      targetPath: winLib,
      workspacePath: winRoot,
    });

    // MSYS 跨盘符、同盘越界、盘符根目录与逻辑工作区内但规范路径指向工作区外的符号链接
    for (const escaped of ['/d/other', '/c/outside', '/c', 'escape-link']) {
      await expect(resolveWorkspaceTarget(escaped, winRoot, { fs })).rejects.toMatchObject({
        code: 'INVALID_ARGS',
      });
    }
  });

  it('resolveWorkspaceTarget 经虚拟 fs 校验正斜杠绝对路径、非法类型、NUL 字节与预中止信号', async () => {
    const absRoot = resolve(sep, 'workspace', 'repo');
    const absSub = join(absRoot, 'src');
    const absOut = resolve(sep, 'outside');
    const { fs } = makeVirtualFs({
      entries: {
        [absRoot]: { canonical: absRoot, type: 'directory' },
        [absSub]: { canonical: absSub, type: 'directory' },
        [absOut]: { canonical: absOut, type: 'directory' },
      },
    });

    await expect(
      resolveWorkspaceTarget(absSub.replace(/\\/g, '/'), absRoot, { fs }),
    ).resolves.toEqual({
      targetPath: absSub,
      workspacePath: absRoot,
    });
    await expect(resolveWorkspaceTarget('/outside', absRoot, { fs })).rejects.toMatchObject({
      code: 'INVALID_ARGS',
    });
    await expect(resolveWorkspaceTarget('/', absRoot, { fs })).rejects.toMatchObject({
      code: 'INVALID_ARGS',
    });

    for (const badPath of [123, null, true, {}, []]) {
      await expect(resolveWorkspaceTarget(badPath, absRoot, { fs })).rejects.toMatchObject({
        code: 'INVALID_ARGS',
      });
    }
    await expect(resolveWorkspaceTarget('src\0bad', absRoot, { fs })).rejects.toMatchObject({
      code: 'INVALID_ARGS',
    });

    const controller = new AbortController();
    controller.abort(new Error('aborted by caller'));
    await expect(
      resolveWorkspaceTarget('src', absRoot, { fs, signal: controller.signal }),
    ).rejects.toThrow('aborted by caller');
  });

  it('resolveWorkspaceTarget 在真实磁盘解析相对路径、回退基准、越界、缺失与符号链接逃逸', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const outside = createTempDir('dsh-cwd-out-');
    const appDir = join(ws, 'packages', 'app');
    const nestedDir = join(appDir, 'src');
    const libDir = join(ws, 'packages', 'lib');
    const filePath = join(ws, 'README.md');
    mkdirSync(nestedDir, { recursive: true });
    mkdirSync(libDir, { recursive: true });
    writeFileSync(filePath, 'hello', 'utf8');

    const canonicalWs = realpathSync(ws);
    const canonicalApp = realpathSync(appDir);
    const canonicalNested = realpathSync(nestedDir);
    const canonicalLib = realpathSync(libDir);

    // 复位输入
    for (const resetInput of [undefined, '', '   ', '\t\n']) {
      await expect(
        resolveWorkspaceTarget(resetInput, ws, { currentDirectory: canonicalNested }),
      ).resolves.toEqual({ targetPath: canonicalWs, workspacePath: canonicalWs });
    }

    // 相对路径、前后空白、反斜杠与跨目录回退
    await expect(resolveWorkspaceTarget('  packages\\app  ', ws)).resolves.toEqual({
      targetPath: canonicalApp,
      workspacePath: canonicalWs,
    });
    await expect(
      resolveWorkspaceTarget('./src', ws, { currentDirectory: canonicalApp }),
    ).resolves.toEqual({
      targetPath: canonicalNested,
      workspacePath: canonicalWs,
    });
    await expect(
      resolveWorkspaceTarget('..\\..\\lib', ws, { currentDirectory: canonicalNested }),
    ).resolves.toEqual({
      targetPath: canonicalLib,
      workspacePath: canonicalWs,
    });
    await expect(
      resolveWorkspaceTarget('.', ws, { currentDirectory: canonicalLib }),
    ).resolves.toEqual({
      targetPath: canonicalLib,
      workspacePath: canonicalWs,
    });
    await expect(
      resolveWorkspaceTarget('../..', ws, { currentDirectory: canonicalLib }),
    ).resolves.toEqual({
      targetPath: canonicalWs,
      workspacePath: canonicalWs,
    });

    // currentDirectory 位于工作区外或不存在时自动回退至 workspaceRoot 作为基准
    await expect(
      resolveWorkspaceTarget('packages/lib', ws, { currentDirectory: outside }),
    ).resolves.toEqual({
      targetPath: canonicalLib,
      workspacePath: canonicalWs,
    });

    // 正斜杠绝对路径优先按绝对路径解析
    await expect(
      resolveWorkspaceTarget(appDir.replace(/\\/g, '/'), ws, { currentDirectory: canonicalLib }),
    ).resolves.toEqual({
      targetPath: canonicalApp,
      workspacePath: canonicalWs,
    });

    // 越界路径报错并包含 workspaceRoot（canonicalApp 位于两层子目录，../../../outside 越出工作区）
    const expectedPrefix = `The workspace root is ${canonicalWs}. New working directory must`;
    for (const escaped of ['../../../outside', 'nested/../../../../outside', outside, '/']) {
      const err = await resolveWorkspaceTarget(escaped, ws, {
        currentDirectory: canonicalApp,
      }).catch((e) => e);
      expect(err).toMatchObject({ code: 'INVALID_ARGS' });
      expect(String(err.message)).toContain(expectedPrefix);
    }

    // 仍在工作区内但不存在的路径、普通文件与不存在目录报 WORKING_DIRECTORY_NOT_FOUND
    for (const missing of ['../../outside', 'README.md', 'does-not-exist']) {
      const err = await resolveWorkspaceTarget(missing, ws, {
        currentDirectory: missing.startsWith('..') ? canonicalApp : canonicalWs,
      }).catch((e) => e);
      expect(err).toMatchObject({ code: 'WORKING_DIRECTORY_NOT_FOUND' });
      expect(String(err.message)).toContain(expectedPrefix);
    }

    // workspaceRoot 不可用时报 WORKING_DIRECTORY_UNAVAILABLE
    await expect(resolveWorkspaceTarget('', join(ws, 'missing-root'))).rejects.toMatchObject({
      code: 'WORKING_DIRECTORY_UNAVAILABLE',
    });
    await expect(resolveWorkspaceTarget('', filePath)).rejects.toMatchObject({
      code: 'WORKING_DIRECTORY_UNAVAILABLE',
    });

    // 真实磁盘目录联接点/符号链接指向工作区外时由 realpath 拦截
    const linkPath = join(ws, 'escape-link');
    symlinkSync(outside, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
    await expect(resolveWorkspaceTarget('escape-link', ws)).rejects.toMatchObject({
      code: 'INVALID_ARGS',
    });
  });
});

describe('change_workdir 工具契约与生命周期', () => {
  it('resolveSessionWorkspaceRoot 按 header.cwd -> defaultDirectory -> get(session) 优先级回落', () => {
    const getSpy = vi.fn(() => '/from-get');
    const service: WorkingDirectoryServiceLike = {
      defaultDirectory: '/from-default',
      get: getSpy,
      set: async (_agent, target) => target,
    };

    expect(
      resolveSessionWorkspaceRoot(service, { session: { header: { cwd: '/from-header' } } }),
    ).toBe('/from-header');
    expect(resolveSessionWorkspaceRoot(service, { session: { header: { cwd: '   ' } } })).toBe(
      '/from-default',
    );
    expect(
      resolveSessionWorkspaceRoot({ get: getSpy, set: service.set }, { session: { id: 's1' } }),
    ).toBe('/from-get');
    expect(() => resolveSessionWorkspaceRoot({ get: getSpy, set: service.set }, {})).toThrowError(
      expect.objectContaining({ code: 'WORKING_DIRECTORY_UNAVAILABLE' }),
    );
  });

  it('createChangeWorkdirTool 区分切换与复位消息、透传 signal 并拦截非法上下文与参数', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const subDir = join(ws, 'packages', 'core');
    mkdirSync(subDir, { recursive: true });
    const canonicalWs = realpathSync(ws);
    const canonicalSub = realpathSync(subDir);

    const setSpy = vi.fn(async (_agent, target: string) => target);
    let current = canonicalWs;
    const service: WorkingDirectoryServiceLike = {
      defaultDirectory: canonicalWs,
      get: () => current,
      set: async (agent, target, signal) => {
        current = await setSpy(agent, target, signal);
        return current;
      },
    };
    const agent: WorkingDirectoryAgentLike = {
      id: 'agent-1',
      session: { id: 'sess-1', header: { cwd: canonicalWs } },
    };
    const tool = createChangeWorkdirTool(() => ({ workingDirectory: service, fs: undefined }));
    const controller = new AbortController();

    const changed = await tool.execute(
      { path: 'packages/core' },
      { agent, signal: controller.signal },
    );
    expect(changed).toEqual({
      message: CHANGE_WORKDIR_CHANGED_MESSAGE,
      cwd: canonicalSub,
      workspace: canonicalWs,
    });
    expect(setSpy).toHaveBeenCalledWith(agent, canonicalSub, controller.signal);

    const reset = await tool.execute({}, { agent });
    expect(reset).toEqual({
      message: CHANGE_WORKDIR_RESET_MESSAGE,
      cwd: canonicalWs,
      workspace: canonicalWs,
    });
    expect(tool.output.render({}, changed)).toEqual([
      { type: 'text', text: CHANGE_WORKDIR_CHANGED_MESSAGE },
    ]);

    setSpy.mockClear();
    await expect(tool.execute({}, {})).rejects.toMatchObject({ code: 'TOOL_CONTEXT_UNAVAILABLE' });
    await expect(tool.execute({}, { agent: { id: 'no-session' } })).rejects.toMatchObject({
      code: 'TOOL_CONTEXT_UNAVAILABLE',
    });
    for (const badArgs of ['packages/core', 123, null, []]) {
      await expect(tool.execute(badArgs, { agent })).rejects.toMatchObject({
        code: 'INVALID_ARGS',
      });
    }
    const unavailableTool = createChangeWorkdirTool(() => ({
      workingDirectory: undefined,
      fs: undefined,
    }));
    await expect(unavailableTool.execute({}, { agent })).rejects.toMatchObject({
      code: 'TOOL_CONTEXT_UNAVAILABLE',
    });
    expect(setSpy).not.toHaveBeenCalled();
  });

  it('apply 注册 change_workdir 工具并在停用时自动注销', () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const host = makeWorkdirHost(ws);

    apply(host.ctx);
    expect(host.registered.has(CHANGE_WORKDIR_TOOL_NAME)).toBe(true);
    host.ctx._dispose();
    expect(host.registered.has(CHANGE_WORKDIR_TOOL_NAME)).toBe(false);
  });
});

describe('shell-workdir.ts 纯变换函数', () => {
  it('stripWorkdirFromDescription 清理原生与 Git Bash 描述中的 workdir 引导句并保持幂等', () => {
    expect(
      stripWorkdirFromDescription(
        'Execute a bash command (`bash -c`) and return its stdout/stderr. Each call runs in a fresh shell; pass `workdir` instead of using `cd`. Managed `$DSH_*` variables.',
      ),
    ).toBe(
      'Execute a bash command (`bash -c`) and return its stdout/stderr. Each call runs in a fresh shell. Managed `$DSH_*` variables.',
    );

    expect(
      stripWorkdirFromDescription(
        'Execute a PowerShell command (`pwsh -Command`) and return its stdout/stderr. Each call runs in a fresh pwsh process; pass `workdir` instead of using `cd`. Paths use native Windows form.',
      ),
    ).toBe(
      'Execute a PowerShell command (`pwsh -Command`) and return its stdout/stderr. Each call runs in a fresh pwsh process. Paths use native Windows form.',
    );

    expect(
      stripWorkdirFromDescription('Run commands. Pass `workdir` instead of using `cd`. Done.'),
    ).toBe('Run commands. Done.');

    const cleanedGitBash = stripWorkdirFromDescription(BASH_DESCRIPTION);
    expect(cleanedGitBash).toBe(EXPECTED_CLEANED_BASH_DESCRIPTION);
    expect(stripWorkdirFromDescription(cleanedGitBash)).toBe(EXPECTED_CLEANED_BASH_DESCRIPTION);

    expect(stripWorkdirFromDescription('Read a file from disk.')).toBe('Read a file from disk.');
    expect(stripWorkdirFromDescription('')).toBe('');
  });

  it('stripWorkdirFromArgs 仅在对象含 workdir 自有键时浅克隆剥离', () => {
    const withWorkdir = { command: 'pwd', workdir: '/tmp', timeout: 1000 };
    const stripped = stripWorkdirFromArgs(withWorkdir);
    expect(stripped).toEqual({ command: 'pwd', timeout: 1000 });
    expect(withWorkdir.workdir).toBe('/tmp');

    const withUndefinedWorkdir = { command: 'pwd', workdir: undefined };
    expect(Object.hasOwn(stripWorkdirFromArgs(withUndefinedWorkdir) as object, 'workdir')).toBe(
      false,
    );

    const withoutWorkdir = { command: 'pwd' };
    expect(stripWorkdirFromArgs(withoutWorkdir)).toBe(withoutWorkdir);

    for (const nonRecord of [undefined, null, 'pwd', 42, ['workdir']]) {
      expect(stripWorkdirFromArgs(nonRecord)).toBe(nonRecord);
    }
  });

  it('buildShellShadowDefinition 按选项组合剥离 workdir 与沙箱字段及 required 列表', async () => {
    const executeSpy = vi.fn(async (args: unknown) => args);
    const presentSpy = vi.fn((args: unknown) => args);
    const original = {
      name: 'bash',
      description: 'Run shell; pass `workdir` instead of using `cd`.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string' },
          workdir: { type: 'string' },
          sandbox_permissions: { type: 'string' },
          justification: { type: 'string' },
        },
        required: ['command', 'workdir', 'sandbox_permissions'],
      },
      execute: executeSpy,
      presentCall: presentSpy,
    };

    // 仅剥离 workdir
    const workdirOnly = buildShellShadowDefinition(original, {
      stripSandbox: false,
      stripWorkdir: true,
    });
    expect(workdirOnly).toBeDefined();
    if (workdirOnly === undefined) throw new Error('missing workdirOnly shadow');
    expect(workdirOnly.description).toBe('Run shell.');
    expect(workdirOnly.parameters).toEqual({
      type: 'object',
      properties: {
        command: { type: 'string' },
        sandbox_permissions: { type: 'string' },
        justification: { type: 'string' },
      },
      required: ['command', 'sandbox_permissions'],
    });
    await (workdirOnly.execute as (args: unknown) => Promise<unknown>)({
      command: 'ls',
      workdir: '/outside',
    });
    (workdirOnly.presentCall as (args: unknown) => unknown)({
      command: 'ls',
      workdir: '/outside',
    });
    expect(executeSpy).toHaveBeenCalledWith({ command: 'ls' }, undefined);
    expect(presentSpy).toHaveBeenCalledWith({ command: 'ls' });

    // 同时剥离 workdir 与沙箱字段
    const both = buildShellShadowDefinition(original, {
      stripSandbox: true,
      stripWorkdir: true,
    });
    expect(both?.parameters).toEqual({
      type: 'object',
      properties: { command: { type: 'string' } },
      required: ['command'],
    });

    // 仅剥离沙箱字段时保留 workdir、原描述与原回调引用
    const sandboxOnly = buildShellShadowDefinition(original, {
      stripSandbox: true,
      stripWorkdir: false,
    });
    expect(sandboxOnly).toBeDefined();
    if (sandboxOnly === undefined) throw new Error('missing sandboxOnly shadow');
    expect(sandboxOnly.description).toBe(original.description);
    expect((sandboxOnly.parameters.properties as Record<string, unknown>).workdir).toBeDefined();
    expect(sandboxOnly.parameters.required).toEqual(['command', 'workdir']);
    expect(sandboxOnly.execute).toBe(executeSpy);
    expect(sandboxOnly.presentCall).toBe(presentSpy);

    // 无任何变更或非法 parameters 时返回 undefined
    expect(
      buildShellShadowDefinition(
        {
          name: 'bash',
          description: 'Run shell.',
          parameters: { type: 'object', properties: { command: { type: 'string' } } },
        },
        { stripSandbox: true, stripWorkdir: true },
      ),
    ).toBeUndefined();
    expect(
      buildShellShadowDefinition(
        {
          name: 'bash',
          description: 'Run shell.',
          parameters: null as unknown as Record<string, unknown>,
        },
        { stripSandbox: true, stripWorkdir: true },
      ),
    ).toBeUndefined();

    // 仅描述含 workdir 引导语且无 execute/presentCall 时仍生成影子且不附加多余回调
    const descOnly = buildShellShadowDefinition(
      {
        name: 'bash',
        description: 'Run shell; pass `workdir` instead of using `cd`.',
        parameters: { type: 'object', properties: { command: { type: 'string' } } },
      },
      { stripSandbox: false, stripWorkdir: true },
    );
    expect(descOnly?.description).toBe('Run shell.');
    expect(descOnly?.execute).toBeUndefined();
    expect(descOnly?.presentCall).toBeUndefined();
  });
});

describe('bash 与 pwsh 的多能力影子协调', () => {
  it('原生与 PTC 会话均移除 bash 与 pwsh 的 workdir 参数并剥离运行时入参', async () => {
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
      expect(shadowed?.parameters.required).toEqual(['command']);
      expect(shadowed?.description).not.toContain('pass `workdir` instead of using `cd`');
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
    const ptcBash = ptcAgent.ctx.tools.registered('bash');
    expect(ptcBash?.parameters.properties.workdir).toBeUndefined();
    expect(ptcBash?.parameters.properties.sandbox_permissions).toBeDefined();
    expect(ptcBash?.description).not.toContain('pass `workdir`');
  });

  it('slimToolSchema 与 changeWorkdir 任意启停顺序均可协同并精确恢复', () => {
    const host = makeShellShadowHost({ presetModule: '@deepseek-ai/dsh-tool-registry-native' });
    host.baseTools.set('bash', host.makeShellTool('bash'));
    host.baseTools.set('pwsh', host.makeShellTool('pwsh'));
    const agent = host.makeAgent('combo-1');

    const attachScope = () => {
      const scope = makeCtx();
      Object.assign(scope as unknown as Record<string, unknown>, {
        tools: (host.ctx as unknown as { tools: unknown }).tools,
        agents: (host.ctx as unknown as { agents: unknown }).agents,
        get: (host.ctx as unknown as { get: unknown }).get,
        on: host.ctx.on.bind(host.ctx),
      });
      return scope;
    };

    const slimScope = attachScope();
    const workdirScope = attachScope();
    applySlimToolSchema(slimScope);
    apply(workdirScope);

    const combinedBash = agent.ctx.tools.get('bash');
    expect(combinedBash?.parameters.properties.workdir).toBeUndefined();
    expect(combinedBash?.parameters.properties.sandbox_permissions).toBeUndefined();
    expect(combinedBash?.parameters.properties.justification).toBeUndefined();

    workdirScope._dispose();
    const slimOnlyBash = agent.ctx.tools.get('bash');
    expect(slimOnlyBash?.parameters.properties.workdir).toBeDefined();
    expect(slimOnlyBash?.parameters.properties.sandbox_permissions).toBeUndefined();

    const workdirScope2 = attachScope();
    apply(workdirScope2);
    slimScope._dispose();
    const workdirOnlyBash = agent.ctx.tools.get('bash');
    expect(workdirOnlyBash?.parameters.properties.workdir).toBeUndefined();
    expect(workdirOnlyBash?.parameters.properties.sandbox_permissions).toBeDefined();
    workdirScope2._dispose();
  });

  it('会话自有层挂载 Git Bash 时通过可逆原地补丁清理 workdir 与描述并在停用后精确恢复', async () => {
    const host = makeShellShadowHost({ presetModule: '@deepseek-ai/dsh-tool-registry-native' });
    const agent = host.makeAgent('gitbash-1');

    host.baseTools.set('bash', host.makeShellTool('bash'));
    apply(host.ctx);

    releaseScopedShellShadow(host.ctx as never, agent, 'bash');
    const ownBash = host.makeShellTool('bash');
    agent.ctx.tools.register(ownBash);
    decorateBashTool(ownBash);
    notifyShellToolsChanged(host.ctx as never, agent);

    expect(ownBash.parameters.properties.workdir).toBeUndefined();
    expect(ownBash.description).toBe(EXPECTED_CLEANED_BASH_DESCRIPTION);

    await ownBash.execute({ command: 'ls', workdir: 'C:\\temp' });
    expect(host.executeCalls.at(-1)).toEqual({ name: 'bash', args: { command: 'ls' } });

    host.ctx._dispose();
    expect(ownBash.description).toBe(BASH_DESCRIPTION);
    expect(ownBash.parameters.properties.workdir).toBeDefined();
    await ownBash.execute({ command: 'ls', workdir: 'C:\\temp' });
    expect(host.executeCalls.at(-1)).toEqual({
      name: 'bash',
      args: { command: 'ls', workdir: 'C:\\temp' },
    });
  });

  it('未注入 agentPresets 的 Cordis Proxy 读取可选服务不抛异常', () => {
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
