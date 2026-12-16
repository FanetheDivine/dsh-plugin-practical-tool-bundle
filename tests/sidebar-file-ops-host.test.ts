/**
 * 右侧文件栏增强宿主文件操作测试：覆盖重命名、多级新建、三类路径解析、
 * 删除、任意目录列表、复制/剪切/粘贴、本机剪贴板读取器与路由装卸。
 */
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { SIDEBAR_FILE_TOOLS_OPS_PATHS } from '../src/rows.ts';
import {
  createSidebarFileOpsService,
  normalizeCreateRelativePath,
  resolvePathInput,
  validateEntryName,
} from '../src/sidebar-file-tools/file-ops.ts';
import { apply } from '../src/sidebar-file-tools/index.ts';
import {
  parseUriListToPaths,
  readOsClipboardPaths,
} from '../src/sidebar-file-tools/os-clipboard.ts';
import type { Context } from '../src/types.ts';
import { makeCtx } from './helpers.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** 创建隔离临时目录并在测试后自动清理。 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-sft-ops-'));
  tempDirs.push(dir);
  return dir;
}

/** 构造模拟 `ctx` 以测试宿主路由注册与清理。 */
function makeOpsRouteHarness(workspaceRoot: string) {
  const routes = new Map<
    string,
    { methods: string[]; fetch: (request: Request) => Response | Promise<Response> }
  >();
  let disposedCount = 0;

  const base = makeCtx() as unknown as Record<string, unknown> & {
    cleanup(): void;
  };
  const disposers: Array<() => void> = [];

  base.connection = {
    fetch: {
      register(route: {
        path: string;
        methods: string[];
        fetch: (request: Request) => Response | Promise<Response>;
      }) {
        routes.set(route.path, { methods: route.methods, fetch: route.fetch });
        return () => {
          routes.delete(route.path);
          disposedCount += 1;
        };
      },
    },
  };
  base.workspaceFiles = {
    async scopeOf() {
      return { workspaceRoot };
    },
  };
  base.get = (key: string) => base[key];
  base.inject = (_deps: string[], fn: (subCtx: unknown) => void) => {
    fn(base);
  };
  base.effect = (fn: () => (() => void) | undefined) => {
    const dispose = fn();
    if (typeof dispose === 'function') disposers.push(dispose);
    return () => {};
  };

  apply(base as unknown as Context);

  return {
    routes,
    get disposedCount() {
      return disposedCount;
    },
    dispose() {
      for (const fn of disposers.splice(0)) fn();
    },
  };
}

describe('sidebar-file-tools path & name validators', () => {
  it('校验文件名拦截空名、路径分隔符、控制字符、非法字符与 Windows 保留名', () => {
    expect(validateEntryName('hello.ts')).toBe(true);
    expect(validateEntryName('.env')).toBe(true);
    expect(validateEntryName('中文 文件.md')).toBe(true);
    expect(validateEntryName('')).toBe(false);
    expect(validateEntryName('.')).toBe(false);
    expect(validateEntryName('..')).toBe(false);
    expect(validateEntryName('a/b')).toBe(false);
    expect(validateEntryName('a\\b')).toBe(false);
    expect(validateEntryName('bad:name')).toBe(false);
    expect(validateEntryName('bad*name')).toBe(false);
    expect(validateEntryName('CON')).toBe(false);
    expect(validateEntryName('nul.txt')).toBe(false);
    expect(validateEntryName('trailing.')).toBe(false);
    expect(validateEntryName('trailing ')).toBe(false);
  });

  it('规范化多级新建路径：忽略前导斜杠、拦截穿越与文件结尾斜杠', () => {
    expect(normalizeCreateRelativePath('/a/b/c.ts', 'file')).toEqual(['a', 'b', 'c.ts']);
    expect(normalizeCreateRelativePath('a//b\\c.ts', 'file')).toEqual(['a', 'b', 'c.ts']);
    expect(normalizeCreateRelativePath('/a/b/c/', 'directory')).toEqual(['a', 'b', 'c']);
    expect(normalizeCreateRelativePath('a/b/', 'file')).toBeUndefined();
    expect(normalizeCreateRelativePath('../escape.ts', 'file')).toBeUndefined();
    expect(normalizeCreateRelativePath('a/../b.ts', 'file')).toBeUndefined();
    expect(normalizeCreateRelativePath('///', 'directory')).toBeUndefined();
  });

  it('按平台解析相对路径、绝对路径与 Windows /c/xx 格式', () => {
    expect(resolvePathInput('/c/projects/demo/src', 'D:\\ws', 'win32')).toBe(
      'C:\\projects\\demo\\src',
    );
    expect(resolvePathInput('/D/notes.md', 'C:\\ws', 'win32')).toBe('D:\\notes.md');
    expect(resolvePathInput('/c', 'D:\\ws', 'win32')).toBe('C:\\');
    expect(resolvePathInput('src/app.ts', 'D:\\ws', 'win32')).toBe('D:\\ws\\src\\app.ts');
    expect(resolvePathInput('C:/Windows/win.ini', 'D:\\ws', 'win32')).toBe('C:\\Windows\\win.ini');
    expect(resolvePathInput('/tmp/a.txt', '/work', 'linux')).toBe('/tmp/a.txt');
    expect(resolvePathInput('/c/projects/a.txt', '/work', 'linux')).toBe('/c/projects/a.txt');
    expect(resolvePathInput('sub/a.txt', '/work', 'linux')).toBe('/work/sub/a.txt');
  });
});

describe('sidebar-file-tools host file ops service', () => {
  it('支持文件与文件夹重命名、仅大小写重命名、防重名冲突与工作区根目录保护', async () => {
    const ws = await createTempDir();
    const oldFile = path.join(ws, 'old.ts');
    const existFile = path.join(ws, 'taken.ts');
    await writeFile(oldFile, 'export const a = 1;', 'utf8');
    await writeFile(existFile, 'taken', 'utf8');

    const service = createSidebarFileOpsService({
      workspaceFiles: () => ({ scopeOf: async () => ({ workspaceRoot: ws }) }),
    });

    // 重名冲突拒绝
    const conflict = await service.rename({
      sessionId: 's1',
      path: oldFile,
      newName: 'taken.ts',
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.error).toBe('already-exists');

    // 工作区根目录禁止重命名
    const rootBlock = await service.rename({
      sessionId: 's1',
      path: ws,
      newName: 'renamed-root',
    });
    expect(rootBlock.ok).toBe(false);
    if (!rootBlock.ok) expect(rootBlock.error).toBe('workspace-root-protected');

    // 正常重命名
    const okRes = await service.rename({
      sessionId: 's1',
      path: oldFile,
      newName: 'fresh.ts',
    });
    expect(okRes.ok).toBe(true);
    expect(await readFile(path.join(ws, 'fresh.ts'), 'utf8')).toBe('export const a = 1;');

    // 仅大小写变更
    const caseRes = await service.rename({
      sessionId: 's1',
      path: path.join(ws, 'fresh.ts'),
      newName: 'Fresh.ts',
    });
    expect(caseRes.ok).toBe(true);
    expect(await readFile(path.join(ws, 'Fresh.ts'), 'utf8')).toBe('export const a = 1;');
  });

  it('支持单级与 /xx/xx 多级新建文件与文件夹且不覆盖已有文件', async () => {
    const ws = await createTempDir();
    const service = createSidebarFileOpsService({
      workspaceFiles: () => ({ scopeOf: async () => ({ workspaceRoot: ws }) }),
    });

    const createdFile = await service.create({
      sessionId: 's1',
      parentPath: ws,
      relativePath: '/nested/deep/demo.ts',
      kind: 'file',
    });
    expect(createdFile.ok).toBe(true);
    if (createdFile.ok) {
      expect(createdFile.createdAncestors.length).toBe(2);
      expect(await readFile(path.join(ws, 'nested', 'deep', 'demo.ts'), 'utf8')).toBe('');
    }

    // 写入内容后重复新建必须拒绝且保留原内容
    await writeFile(path.join(ws, 'nested', 'deep', 'demo.ts'), 'keep-me', 'utf8');
    const dup = await service.create({
      sessionId: 's1',
      parentPath: ws,
      relativePath: 'nested/deep/demo.ts',
      kind: 'file',
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.error).toBe('already-exists');
    expect(await readFile(path.join(ws, 'nested', 'deep', 'demo.ts'), 'utf8')).toBe('keep-me');

    // 多级新建目录
    const createdDir = await service.create({
      sessionId: 's1',
      parentPath: ws,
      relativePath: '/alpha/beta/gamma/',
      kind: 'directory',
    });
    expect(createdDir.ok).toBe(true);
    const info = await lstat(path.join(ws, 'alpha', 'beta', 'gamma'));
    expect(info.isDirectory()).toBe(true);
  });

  it('支持删除文件与非空文件夹、保护根目录，且软链接仅删链接本身', async () => {
    const ws = await createTempDir();
    const outside = await createTempDir();
    const sub = path.join(ws, 'sub');
    await mkdir(sub, { recursive: true });
    await writeFile(path.join(sub, 'inner.txt'), 'hello', 'utf8');
    await writeFile(path.join(outside, 'safe.txt'), 'preserve', 'utf8');

    const service = createSidebarFileOpsService({
      workspaceFiles: () => ({ scopeOf: async () => ({ workspaceRoot: ws }) }),
    });

    // 根目录禁止删除
    const rootBlock = await service.delete({ sessionId: 's1', path: ws });
    expect(rootBlock.ok).toBe(false);
    if (!rootBlock.ok) expect(rootBlock.error).toBe('workspace-root-protected');

    // 非空文件夹删除
    const delDir = await service.delete({ sessionId: 's1', path: sub });
    expect(delDir.ok).toBe(true);
    if (delDir.ok) expect(delDir.kind).toBe('directory');

    // 软链接仅删链接本身（Windows 若缺权限创建符号链接则跳过该断言分支）
    const linkPath = path.join(ws, 'ext-link');
    let symlinkCreated = false;
    try {
      await symlink(outside, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
      symlinkCreated = true;
    } catch {
      symlinkCreated = false;
    }
    if (symlinkCreated) {
      const delLink = await service.delete({ sessionId: 's1', path: linkPath });
      expect(delLink.ok).toBe(true);
      if (delLink.ok) expect(delLink.kind).toBe('symlink');
      expect(await readFile(path.join(outside, 'safe.txt'), 'utf8')).toBe('preserve');
    }
  });

  it('支持任意目录列表（含工作区外目录）与路径解析', async () => {
    const ws = await createTempDir();
    const external = await createTempDir();
    await mkdir(path.join(external, 'zeta'));
    await writeFile(path.join(external, '.secret'), '1', 'utf8');
    await writeFile(path.join(external, 'alpha.txt'), 'hi', 'utf8');

    const service = createSidebarFileOpsService({
      workspaceFiles: () => ({ scopeOf: async () => ({ workspaceRoot: ws }) }),
    });

    const resolved = await service.resolve({
      sessionId: 's1',
      input: external,
      baseDir: ws,
    });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.kind).toBe('directory');
      expect(resolved.insideWorkspace).toBe(false);
    }

    const listed = await service.list('s1', external);
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.entries.map((e) => e.name)).toEqual(['zeta', '.secret', 'alpha.txt']);
      expect(listed.entries[0]?.type).toBe('directory');
      expect(listed.entries[1]?.hidden).toBe(true);
    }
  });

  it('支持复制与剪切粘贴文件和嵌套文件夹、自动生成不重名副本、拦截自身子目录循环与上传降级', async () => {
    const ws = await createTempDir();
    const srcDir = path.join(ws, 'pkg');
    const nestedDir = path.join(srcDir, 'nested');
    const dstDir = path.join(ws, 'dest');
    await mkdir(nestedDir, { recursive: true });
    await mkdir(dstDir, { recursive: true });
    await writeFile(path.join(srcDir, 'a.txt'), 'content-a', 'utf8');
    await writeFile(path.join(nestedDir, 'b.txt'), 'content-b', 'utf8');

    const service = createSidebarFileOpsService({
      workspaceFiles: () => ({ scopeOf: async () => ({ workspaceRoot: ws }) }),
      readOsClipboard: async () => ({ paths: [path.join(srcDir, 'a.txt')], supported: true }),
    });

    // 同目录复制粘贴 -> 生成 `a copy.txt` 与 `a copy 2.txt`
    const copy1 = await service.paste({
      sessionId: 's1',
      targetDir: srcDir,
      mode: 'copy',
      source: 'paths',
      paths: [path.join(srcDir, 'a.txt')],
    });
    expect(copy1.ok).toBe(true);
    if (copy1.ok) expect(path.basename(copy1.items[0]?.destPath ?? '')).toBe('a copy.txt');

    const copy2 = await service.paste({
      sessionId: 's1',
      targetDir: srcDir,
      mode: 'copy',
      source: 'paths',
      paths: [path.join(srcDir, 'a.txt')],
    });
    expect(copy2.ok).toBe(true);
    if (copy2.ok) expect(path.basename(copy2.items[0]?.destPath ?? '')).toBe('a copy 2.txt');

    // 把目录粘贴到自身子目录 -> 拦截循环
    const cycle = await service.paste({
      sessionId: 's1',
      targetDir: nestedDir,
      mode: 'copy',
      source: 'paths',
      paths: [srcDir],
    });
    expect(cycle.ok).toBe(false);
    if (!cycle.ok) expect(cycle.error).toBe('self-descendant-cycle');

    // 复制整个嵌套文件夹到目标目录
    const copyFolder = await service.paste({
      sessionId: 's1',
      targetDir: dstDir,
      mode: 'copy',
      source: 'paths',
      paths: [srcDir],
    });
    expect(copyFolder.ok).toBe(true);
    expect(await readFile(path.join(dstDir, 'pkg', 'nested', 'b.txt'), 'utf8')).toBe('content-b');

    // 系统剪贴板粘贴
    const osPaste = await service.paste({
      sessionId: 's1',
      targetDir: dstDir,
      mode: 'copy',
      source: 'os-clipboard',
    });
    expect(osPaste.ok).toBe(true);
    expect(await readFile(path.join(dstDir, 'a.txt'), 'utf8')).toBe('content-a');

    // 剪切移动文件
    const moveRes = await service.paste({
      sessionId: 's1',
      targetDir: dstDir,
      mode: 'move',
      source: 'paths',
      paths: [path.join(srcDir, 'a copy 2.txt')],
    });
    expect(moveRes.ok).toBe(true);
    expect(await readFile(path.join(dstDir, 'a copy 2.txt'), 'utf8')).toBe('content-a');
    await expect(lstat(path.join(srcDir, 'a copy 2.txt'))).rejects.toThrow();

    // 远程上传降级模式
    const uploadRes = await service.paste({
      sessionId: 's1',
      targetDir: dstDir,
      mode: 'copy',
      source: 'upload',
      files: [
        { relativePath: 'up/hello.txt', contentBase64: Buffer.from('from-web').toString('base64') },
      ],
    });
    expect(uploadRes.ok).toBe(true);
    expect(await readFile(path.join(dstDir, 'up', 'hello.txt'), 'utf8')).toBe('from-web');
  });

  it('跨平台系统剪贴板读取器解析 Windows、macOS 与 Linux 输出', async () => {
    const winRes = await readOsClipboardPaths({
      platform: 'win32',
      execFile: async () => ({ stdout: '["C:\\\\a.txt","C:\\\\dir"]' }),
    });
    expect(winRes).toEqual({ paths: ['C:\\a.txt', 'C:\\dir'], supported: true });

    const macRes = await readOsClipboardPaths({
      platform: 'darwin',
      execFile: async () => ({ stdout: '["/tmp/one.txt"]' }),
    });
    expect(macRes).toEqual({ paths: ['/tmp/one.txt'], supported: true });

    expect(parseUriListToPaths('# comment\nfile:///tmp/hello%20world.txt\n')).toHaveLength(1);
  });

  it('apply 注册 7 条 /ops/* 路由并在停用时完整卸载', async () => {
    const ws = await createTempDir();
    const harness = makeOpsRouteHarness(ws);

    for (const routePath of Object.values(SIDEBAR_FILE_TOOLS_OPS_PATHS)) {
      expect(harness.routes.has(routePath)).toBe(true);
    }

    const createRoute = harness.routes.get(SIDEBAR_FILE_TOOLS_OPS_PATHS.create);
    expect(createRoute).toBeDefined();
    const response = await createRoute?.fetch(
      new Request(`http://127.0.0.1${SIDEBAR_FILE_TOOLS_OPS_PATHS.create}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: 's1',
          parentPath: ws,
          relativePath: '/via-route/test.txt',
          kind: 'file',
        }),
      }),
    );
    expect(response?.status).toBe(200);
    expect(await readFile(path.join(ws, 'via-route', 'test.txt'), 'utf8')).toBe('');

    harness.dispose();
    for (const routePath of Object.values(SIDEBAR_FILE_TOOLS_OPS_PATHS)) {
      expect(harness.routes.has(routePath)).toBe(false);
    }
    expect(harness.disposedCount).toBeGreaterThanOrEqual(7);
  });
});
