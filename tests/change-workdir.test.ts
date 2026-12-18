// change_workdir 工具测试：工作区复位、宽松子路径解析、初始工作区基准、越界与外指符号链接拦截、错误语义及生命周期。
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  apply,
  CHANGE_WORKDIR_TOOL_NAME,
  type ChangeWorkdirToolDefinition,
  type WorkingDirectoryAgentLike,
  type WorkingDirectoryServiceLike,
} from '../src/change-workdir/index.ts';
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
    expect(tool?.output.schema).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['cwd', 'workspace'],
    });
    expect(tool?.output.render({}, { cwd: ws, workspace: ws })).toEqual([
      { type: 'text', text: JSON.stringify({ cwd: ws, workspace: ws }) },
    ]);

    host.ctx._dispose();
    expect(host.registered.has(CHANGE_WORKDIR_TOOL_NAME)).toBe(false);
  });

  it('相对子路径、带前导斜杠子路径与工作区内绝对路径均可切换，且二次切换仍基于初始工作区', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const appDir = join(ws, 'packages', 'app');
    const libDir = join(ws, 'packages', 'lib');
    mkdirSync(appDir, { recursive: true });
    mkdirSync(libDir, { recursive: true });
    const host = makeWorkdirHost(ws);
    apply(host.ctx);
    const tool = requireTool(host.registered);

    const r1 = await tool.execute({ path: 'packages/app' }, { agent: host.agent });
    expect(r1).toEqual({ cwd: realpathSync(appDir), workspace: ws });
    expect(host.currentCwd()).toBe(realpathSync(appDir));

    // 已处于 packages/app 时再传 packages/lib，仍按工作区根目录解析。
    const r2 = await tool.execute({ path: 'packages/lib' }, { agent: host.agent });
    expect(r2).toEqual({ cwd: realpathSync(libDir), workspace: ws });

    // 支持带前导斜杠的宽松子路径。
    const r3 = await tool.execute({ path: '/packages/app/' }, { agent: host.agent });
    expect(r3).toEqual({ cwd: realpathSync(appDir), workspace: ws });

    // 支持位于工作区内的显式绝对路径。
    const r4 = await tool.execute({ path: libDir }, { agent: host.agent });
    expect(r4).toEqual({ cwd: realpathSync(libDir), workspace: ws });
  });

  it('省略、undefined、空串、空白串、"/"、"///"、"." 与 "./" 均改回初始工作区根目录', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const subDir = join(ws, 'sub');
    mkdirSync(subDir, { recursive: true });
    const host = makeWorkdirHost(ws);
    apply(host.ctx);
    const tool = requireTool(host.registered);

    for (const resetArg of [
      undefined,
      {},
      { path: undefined },
      { path: '' },
      { path: '   ' },
      { path: '/' },
      { path: '///' },
      { path: '.' },
      { path: './' },
    ]) {
      host.setCurrentCwd(realpathSync(subDir));
      const res = await tool.execute(resetArg, { agent: host.agent });
      expect(res).toEqual({ cwd: ws, workspace: ws });
      expect(host.currentCwd()).toBe(ws);
    }
  });

  it('会话处于 worktree 目录时仍以 session.header.cwd 为工作区基准', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const wtDir = join(ws, 'worktrees', 'feat-1');
    const subDir = join(ws, 'packages', 'core');
    mkdirSync(wtDir, { recursive: true });
    mkdirSync(subDir, { recursive: true });
    const host = makeWorkdirHost(ws);
    host.setCurrentCwd(wtDir);
    apply(host.ctx);
    const tool = requireTool(host.registered);

    const r1 = await tool.execute({ path: 'packages/core' }, { agent: host.agent });
    expect(r1).toEqual({ cwd: realpathSync(subDir), workspace: ws });

    const r2 = await tool.execute({ path: '/' }, { agent: host.agent });
    expect(r2).toEqual({ cwd: ws, workspace: ws });
  });

  it('重复切换到当前所在目录不产生冗余事件或通知', async () => {
    const ws = createTempDir('dsh-cwd-ws-');
    const host = makeWorkdirHost(ws);
    apply(host.ctx);
    const tool = requireTool(host.registered);

    const res = await tool.execute({ path: '/' }, { agent: host.agent });
    expect(res).toEqual({ cwd: ws, workspace: ws });
    expect(host.events).toHaveLength(0);
    expect(host.notices).toHaveLength(0);
  });

  it('拒绝越界相对路径、工作区外绝对路径、普通文件、不存在目录、NUL 字节与无 Agent 调用', async () => {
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

    await expect(tool.execute({ path: '../outside' }, { agent: host.agent })).rejects.toMatchObject(
      {
        code: 'INVALID_ARGS',
      },
    );
    await expect(
      tool.execute({ path: 'packages/../../outside' }, { agent: host.agent }),
    ).rejects.toMatchObject({
      code: 'INVALID_ARGS',
    });
    await expect(tool.execute({ path: outside }, { agent: host.agent })).rejects.toMatchObject({
      code: 'INVALID_ARGS',
    });
    await expect(tool.execute({ path: 'README.md' }, { agent: host.agent })).rejects.toMatchObject({
      code: 'WORKING_DIRECTORY_NOT_FOUND',
    });
    await expect(
      tool.execute({ path: 'does-not-exist' }, { agent: host.agent }),
    ).rejects.toMatchObject({
      code: 'WORKING_DIRECTORY_NOT_FOUND',
    });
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
