/**
 * 右侧文件栏增强宿主文件操作与剪贴板单元测试：覆盖路径/名称校验、单级与多级新建、
 * 重命名、删除（含符号链接）、目录列表与截断、复制/上传粘贴上限与循环拦截、剪贴板输出解析。
 */
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createSidebarFileOpsService,
  normalizeCreateRelativePath,
  resolvePathInput,
  toPosixSlash,
  validateEntryName,
} from '../src/sidebar-file-tools/file-ops.ts';
import {
  parseUriListToPaths,
  readOsClipboardPaths,
} from '../src/sidebar-file-tools/os-clipboard.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** 创建隔离临时目录并在每条用例结束后彻底清理。 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-sft-ops-'));
  tempDirs.push(dir);
  return dir;
}

/** 创建指向目标目录的符号链接（Windows 使用无需提权的 junction，POSIX 使用 dir）。 */
async function createDirLink(targetDir: string, linkPath: string): Promise<void> {
  await symlink(targetDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
}

describe('file-ops 路径与文件名纯函数校验', () => {
  it('toPosixSlash 统一反斜杠为正斜杠并保持正斜杠不变', () => {
    expect(toPosixSlash('C:\\projects\\demo\\a.ts')).toBe('C:/projects/demo/a.ts');
    expect(toPosixSlash('/usr/local/bin')).toBe('/usr/local/bin');
  });

  it('validateEntryName 拦截空名、点段、路径分隔符、控制字符、非法字符、尾部空格点与 Windows 保留名', () => {
    expect(validateEntryName('hello.ts')).toBe(true);
    expect(validateEntryName('.env')).toBe(true);
    expect(validateEntryName('中文 文件.md')).toBe(true);
    expect(validateEntryName('CON1')).toBe(true);

    expect(validateEntryName('')).toBe(false);
    expect(validateEntryName('.')).toBe(false);
    expect(validateEntryName('..')).toBe(false);
    expect(validateEntryName('a/b')).toBe(false);
    expect(validateEntryName('a\\b')).toBe(false);
    expect(validateEntryName('a\0b')).toBe(false);
    expect(validateEntryName('a\nb')).toBe(false);
    expect(validateEntryName('a\x7fb')).toBe(false);
    expect(validateEntryName('bad<name')).toBe(false);
    expect(validateEntryName('bad>name')).toBe(false);
    expect(validateEntryName('bad:name')).toBe(false);
    expect(validateEntryName('bad"name')).toBe(false);
    expect(validateEntryName('bad|name')).toBe(false);
    expect(validateEntryName('bad?name')).toBe(false);
    expect(validateEntryName('bad*name')).toBe(false);
    expect(validateEntryName('CON')).toBe(false);
    expect(validateEntryName('prn')).toBe(false);
    expect(validateEntryName('AUX.log')).toBe(false);
    expect(validateEntryName('nul.txt')).toBe(false);
    expect(validateEntryName('com1.txt')).toBe(false);
    expect(validateEntryName('LPT9')).toBe(false);
    expect(validateEntryName('trailing.')).toBe(false);
    expect(validateEntryName('trailing ')).toBe(false);
  });

  it('normalizeCreateRelativePath 规范化单级/多级路径并拦截穿越、控制字符与非法段', () => {
    expect(normalizeCreateRelativePath('demo.ts', 'file')).toEqual(['demo.ts']);
    expect(normalizeCreateRelativePath('/a/b/c.ts', 'file')).toEqual(['a', 'b', 'c.ts']);
    expect(normalizeCreateRelativePath('a//b\\c.ts', 'file')).toEqual(['a', 'b', 'c.ts']);
    expect(normalizeCreateRelativePath('dir', 'directory')).toEqual(['dir']);
    expect(normalizeCreateRelativePath('/a/b/c/', 'directory')).toEqual(['a', 'b', 'c']);

    expect(normalizeCreateRelativePath('', 'file')).toBeUndefined();
    expect(normalizeCreateRelativePath('   ', 'directory')).toBeUndefined();
    expect(normalizeCreateRelativePath('///', 'directory')).toBeUndefined();
    expect(normalizeCreateRelativePath('a/b/', 'file')).toBeUndefined();
    expect(normalizeCreateRelativePath('a\\', 'file')).toBeUndefined();
    expect(normalizeCreateRelativePath('../escape.ts', 'file')).toBeUndefined();
    expect(normalizeCreateRelativePath('a/../b.ts', 'file')).toBeUndefined();
    expect(normalizeCreateRelativePath('./a.ts', 'file')).toBeUndefined();
    expect(normalizeCreateRelativePath('a/CON/b.ts', 'file')).toBeUndefined();
    expect(normalizeCreateRelativePath('a/bad:name.ts', 'file')).toBeUndefined();
    expect(normalizeCreateRelativePath('a/\0b.ts', 'file')).toBeUndefined();
  });

  it('resolvePathInput 按平台解析相对路径、绝对路径、UNC 与 Windows /c/xx 格式并拦截非法输入', () => {
    // win32
    expect(resolvePathInput('/c/projects/demo/src', 'D:\\ws', 'win32')).toBe(
      'C:\\projects\\demo\\src',
    );
    expect(resolvePathInput('/D/notes.md', 'C:\\ws', 'win32')).toBe('D:\\notes.md');
    expect(resolvePathInput('/c', 'D:\\ws', 'win32')).toBe('C:\\');
    expect(resolvePathInput('/c/', 'D:\\ws', 'win32')).toBe('C:\\');
    expect(resolvePathInput('d:', 'C:\\ws', 'win32')).toBe('D:\\');
    expect(resolvePathInput('C:/Windows/win.ini', 'D:\\ws', 'win32')).toBe('C:\\Windows\\win.ini');
    expect(resolvePathInput('//server/share/file.txt', 'D:\\ws', 'win32')).toBe(
      '\\\\server\\share\\file.txt',
    );
    expect(resolvePathInput('src/app.ts', 'D:\\ws', 'win32')).toBe('D:\\ws\\src\\app.ts');
    expect(resolvePathInput('/etc/hosts', 'D:\\ws', 'win32')).toBeUndefined();
    expect(resolvePathInput('/', 'D:\\ws', 'win32')).toBeUndefined();
    expect(resolvePathInput('src/app.ts', undefined, 'win32')).toBeUndefined();

    // linux / darwin
    expect(resolvePathInput('/tmp/a.txt', '/work', 'linux')).toBe('/tmp/a.txt');
    expect(resolvePathInput('/c/projects/a.txt', '/work', 'linux')).toBe('/c/projects/a.txt');
    expect(resolvePathInput('sub/a.txt', '/work', 'linux')).toBe('/work/sub/a.txt');
    expect(resolvePathInput('sub/a.txt', undefined, 'linux')).toBeUndefined();
    expect(resolvePathInput('sub/a.txt', '   ', 'darwin')).toBeUndefined();

    // 通用非法输入
    expect(resolvePathInput('', '/work', 'linux')).toBeUndefined();
    expect(resolvePathInput('   ', 'D:\\ws', 'win32')).toBeUndefined();
    expect(resolvePathInput('a\0b', '/work', 'linux')).toBeUndefined();
    expect(resolvePathInput('a\nb', 'D:\\ws', 'win32')).toBeUndefined();
  });
});

describe('createSidebarFileOpsService 文件操作与边界', () => {
  it('create 支持单级与多级新建文件/文件夹，并拦截重名冲突、路径穿越与非目录父路径', async () => {
    const ws = await createTempDir();
    const service = createSidebarFileOpsService({
      workspaceFiles: () => ({ scopeOf: async () => ({ workspaceRoot: ws }) }),
    });

    // 单级新建文件与目录
    const singleFile = await service.create({
      sessionId: 's1',
      parentPath: ws,
      relativePath: 'single.txt',
      kind: 'file',
    });
    expect(singleFile).toEqual({
      ok: true,
      createdPath: toPosixSlash(path.join(ws, 'single.txt')),
      kind: 'file',
      createdAncestors: [],
    });
    expect(await readFile(path.join(ws, 'single.txt'), 'utf8')).toBe('');

    const singleDir = await service.create({
      sessionId: 's1',
      parentPath: ws,
      relativePath: 'plain-dir',
      kind: 'directory',
    });
    expect(singleDir).toEqual({
      ok: true,
      createdPath: toPosixSlash(path.join(ws, 'plain-dir')),
      kind: 'directory',
      createdAncestors: [],
    });

    // 多级新建文件
    const createdFile = await service.create({
      sessionId: 's1',
      parentPath: ws,
      relativePath: '/nested/deep/demo.ts',
      kind: 'file',
    });
    expect(createdFile).toEqual({
      ok: true,
      createdPath: toPosixSlash(path.join(ws, 'nested', 'deep', 'demo.ts')),
      kind: 'file',
      createdAncestors: [
        toPosixSlash(path.join(ws, 'nested')),
        toPosixSlash(path.join(ws, 'nested', 'deep')),
      ],
    });
    expect(await readFile(path.join(ws, 'nested', 'deep', 'demo.ts'), 'utf8')).toBe('');

    // 重复新建必须拒绝并保留原内容
    await writeFile(path.join(ws, 'nested', 'deep', 'demo.ts'), 'keep-me', 'utf8');
    expect(
      await service.create({
        sessionId: 's1',
        parentPath: ws,
        relativePath: 'nested/deep/demo.ts',
        kind: 'file',
      }),
    ).toMatchObject({ ok: false, status: 409, error: 'already-exists' });
    expect(await readFile(path.join(ws, 'nested', 'deep', 'demo.ts'), 'utf8')).toBe('keep-me');

    // 多级新建目录
    const createdDir = await service.create({
      sessionId: 's1',
      parentPath: ws,
      relativePath: '/alpha/beta/gamma/',
      kind: 'directory',
    });
    expect(createdDir).toEqual({
      ok: true,
      createdPath: toPosixSlash(path.join(ws, 'alpha', 'beta', 'gamma')),
      kind: 'directory',
      createdAncestors: [
        toPosixSlash(path.join(ws, 'alpha')),
        toPosixSlash(path.join(ws, 'alpha', 'beta')),
      ],
    });
    expect((await lstat(path.join(ws, 'alpha', 'beta', 'gamma'))).isDirectory()).toBe(true);

    // 边界：中间段与已有文件冲突、parentPath 非目录、parentPath 不存在、路径穿越、非法载荷
    expect(
      await service.create({
        sessionId: 's1',
        parentPath: ws,
        relativePath: 'single.txt/child.ts',
        kind: 'file',
      }),
    ).toMatchObject({ ok: false, status: 400, error: 'not-directory' });

    expect(
      await service.create({
        sessionId: 's1',
        parentPath: path.join(ws, 'single.txt'),
        relativePath: 'child.ts',
        kind: 'file',
      }),
    ).toMatchObject({ ok: false, status: 400, error: 'not-directory' });

    expect(
      await service.create({
        sessionId: 's1',
        parentPath: path.join(ws, 'no-such-parent'),
        relativePath: 'child.ts',
        kind: 'file',
      }),
    ).toMatchObject({ ok: false, status: 404, error: 'not-found' });

    expect(
      await service.create({
        sessionId: 's1',
        parentPath: ws,
        relativePath: '../escape.ts',
        kind: 'file',
      }),
    ).toMatchObject({ ok: false, status: 400, error: 'invalid-path' });

    expect(await service.create(null)).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-request',
    });
    expect(
      await service.create({ parentPath: ws, relativePath: 'a.ts', kind: 'symlink' }),
    ).toMatchObject({ ok: false, status: 400, error: 'invalid-request' });
  });

  it('rename 支持文件/目录重命名、同名幂等、仅大小写变更，并拦截重名冲突、非法名称与根目录保护', async () => {
    const ws = await createTempDir();
    const oldFile = path.join(ws, 'old.ts');
    const existFile = path.join(ws, 'taken.ts');
    const subDir = path.join(ws, 'dir-a');
    await writeFile(oldFile, 'export const a = 1;', 'utf8');
    await writeFile(existFile, 'taken', 'utf8');
    await mkdir(subDir);

    const service = createSidebarFileOpsService({
      workspaceFiles: () => ({ scopeOf: async () => ({ workspaceRoot: ws }) }),
    });

    // 重名冲突拒绝
    expect(
      await service.rename({ sessionId: 's1', path: oldFile, newName: 'taken.ts' }),
    ).toMatchObject({ ok: false, status: 409, error: 'already-exists' });

    // 工作区根目录保护
    expect(
      await service.rename({ sessionId: 's1', path: ws, newName: 'renamed-root' }),
    ).toMatchObject({ ok: false, status: 400, error: 'workspace-root-protected' });

    // 非法名称、缺失源文件、非法载荷与无法解析的相对路径
    expect(
      await service.rename({ sessionId: 's1', path: oldFile, newName: '../evil.ts' }),
    ).toMatchObject({ ok: false, status: 400, error: 'invalid-name' });
    expect(
      await service.rename({ sessionId: 's1', path: path.join(ws, 'missing.ts'), newName: 'x.ts' }),
    ).toMatchObject({ ok: false, status: 404, error: 'not-found' });
    expect(await service.rename({ path: 'rel.ts', newName: 'b.ts' })).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-path',
    });
    expect(await service.rename(undefined)).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-request',
    });

    // 同名幂等
    expect(await service.rename({ sessionId: 's1', path: oldFile, newName: 'old.ts' })).toEqual({
      ok: true,
      oldPath: toPosixSlash(oldFile),
      newPath: toPosixSlash(oldFile),
      kind: 'file',
    });

    // 正常文件与目录重命名
    const okFile = await service.rename({ sessionId: 's1', path: oldFile, newName: 'fresh.ts' });
    expect(okFile).toEqual({
      ok: true,
      oldPath: toPosixSlash(oldFile),
      newPath: toPosixSlash(path.join(ws, 'fresh.ts')),
      kind: 'file',
    });
    expect(await readFile(path.join(ws, 'fresh.ts'), 'utf8')).toBe('export const a = 1;');

    const okDir = await service.rename({ sessionId: 's1', path: subDir, newName: 'dir-b' });
    expect(okDir).toEqual({
      ok: true,
      oldPath: toPosixSlash(subDir),
      newPath: toPosixSlash(path.join(ws, 'dir-b')),
      kind: 'directory',
    });

    // 仅大小写变更
    const caseRes = await service.rename({
      sessionId: 's1',
      path: path.join(ws, 'fresh.ts'),
      newName: 'Fresh.ts',
    });
    expect(caseRes).toEqual({
      ok: true,
      oldPath: toPosixSlash(path.join(ws, 'fresh.ts')),
      newPath: toPosixSlash(path.join(ws, 'Fresh.ts')),
      kind: 'file',
    });
    expect(await readFile(path.join(ws, 'Fresh.ts'), 'utf8')).toBe('export const a = 1;');
  });

  it('delete 支持删除文件与非空文件夹、保护根目录，且符号链接仅删链接本身不破坏目标', async () => {
    const ws = await createTempDir();
    const outside = await createTempDir();
    const plainFile = path.join(ws, 'temp.txt');
    const sub = path.join(ws, 'sub');
    await mkdir(sub, { recursive: true });
    await writeFile(plainFile, 'bye', 'utf8');
    await writeFile(path.join(sub, 'inner.txt'), 'hello', 'utf8');
    await writeFile(path.join(outside, 'safe.txt'), 'preserve', 'utf8');

    const linkPath = path.join(ws, 'ext-link');
    await createDirLink(outside, linkPath);

    const service = createSidebarFileOpsService({
      workspaceFiles: () => ({ scopeOf: async () => ({ workspaceRoot: ws }) }),
    });

    // 根目录禁止删除
    expect(await service.delete({ sessionId: 's1', path: ws })).toMatchObject({
      ok: false,
      status: 400,
      error: 'workspace-root-protected',
    });

    // 缺失目标与非法载荷
    expect(
      await service.delete({ sessionId: 's1', path: path.join(ws, 'missing.txt') }),
    ).toMatchObject({ ok: false, status: 404, error: 'not-found' });
    expect(await service.delete({ path: 'relative-without-ws.txt' })).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-path',
    });
    expect(await service.delete(null)).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-request',
    });

    // 删除常规文件
    expect(await service.delete({ sessionId: 's1', path: plainFile })).toEqual({
      ok: true,
      deletedPath: toPosixSlash(plainFile),
      kind: 'file',
    });
    await expect(lstat(plainFile)).rejects.toMatchObject({ code: 'ENOENT' });

    // 删除非空文件夹
    expect(await service.delete({ sessionId: 's1', path: sub })).toEqual({
      ok: true,
      deletedPath: toPosixSlash(sub),
      kind: 'directory',
    });
    await expect(lstat(sub)).rejects.toMatchObject({ code: 'ENOENT' });

    // 符号链接仅删除链接本身，目标目录与内部文件完好无损
    expect(await service.delete({ sessionId: 's1', path: linkPath })).toEqual({
      ok: true,
      deletedPath: toPosixSlash(linkPath),
      kind: 'symlink',
    });
    await expect(lstat(linkPath)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await readFile(path.join(outside, 'safe.txt'), 'utf8')).toBe('preserve');
  });

  it('resolve 与 list 支持工作区内外路径、排序、隐藏与符号链接标记及 maxListEntries 截断', async () => {
    const ws = await createTempDir();
    const external = await createTempDir();
    const linkTarget = await createTempDir();
    const vanishedTarget = await createTempDir();

    await writeFile(path.join(ws, 'inside.txt'), 'in', 'utf8');
    await mkdir(path.join(external, 'zeta'));
    await mkdir(path.join(external, 'dir2'));
    await mkdir(path.join(external, 'dir10'));
    await writeFile(path.join(external, '.secret'), '1', 'utf8');
    await writeFile(path.join(external, 'alpha.txt'), 'hi', 'utf8');
    await createDirLink(linkTarget, path.join(external, 'linked-dir'));
    await createDirLink(vanishedTarget, path.join(external, 'broken-link'));
    await rm(vanishedTarget, { recursive: true, force: true });

    const service = createSidebarFileOpsService({
      workspaceFiles: () => ({ scopeOf: async () => ({ workspaceRoot: ws }) }),
    });

    // resolve：工作区内相对路径、工作区外目录、缺失与非法输入
    expect(await service.resolve({ sessionId: 's1', input: 'inside.txt' })).toEqual({
      ok: true,
      absolutePath: toPosixSlash(path.join(ws, 'inside.txt')),
      kind: 'file',
      insideWorkspace: true,
      workspaceRoot: toPosixSlash(ws),
    });
    expect(await service.resolve({ sessionId: 's1', input: external, baseDir: ws })).toEqual({
      ok: true,
      absolutePath: toPosixSlash(external),
      kind: 'directory',
      insideWorkspace: false,
      workspaceRoot: toPosixSlash(ws),
    });
    expect(
      await service.resolve({ sessionId: 's1', input: path.join(ws, 'missing.txt') }),
    ).toMatchObject({ ok: false, status: 404, error: 'not-found' });
    expect(await service.resolve({ sessionId: 's1', input: '' })).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-path',
    });
    expect(await service.resolve(null)).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-request',
    });

    // list：目录优先且按自然序排列、隐藏与符号链接标记准确
    const listed = await service.list('s1', external);
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.truncated).toBe(false);
    expect(listed.entries.map((e) => [e.name, e.type, e.isSymlink, e.hidden])).toEqual([
      ['dir2', 'directory', false, false],
      ['dir10', 'directory', false, false],
      ['linked-dir', 'directory', true, false],
      ['zeta', 'directory', false, false],
      ['.secret', 'file', false, true],
      ['alpha.txt', 'file', false, false],
      ['broken-link', 'other', true, false],
    ]);

    // list：maxListEntries 截断与边界校验
    const truncatedService = createSidebarFileOpsService({
      workspaceFiles: () => ({ scopeOf: async () => ({ workspaceRoot: ws }) }),
      maxListEntries: 3,
    });
    const truncatedRes = await truncatedService.list('s1', external);
    expect(truncatedRes.ok).toBe(true);
    if (truncatedRes.ok) {
      expect(truncatedRes.truncated).toBe(true);
      expect(truncatedRes.entries).toHaveLength(3);
      expect(truncatedRes.entries.map((e) => e.name)).toEqual(['dir2', 'dir10', 'linked-dir']);
    }

    // list 错误分支：非目录、不存在、空路径
    expect(await service.list('s1', path.join(ws, 'inside.txt'))).toMatchObject({
      ok: false,
      status: 400,
      error: 'not-directory',
    });
    expect(await service.list('s1', path.join(ws, 'no-dir'))).toMatchObject({
      ok: false,
      status: 404,
      error: 'not-found',
    });
    expect(await service.list(undefined, '')).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-request',
    });
  });

  it('paste 支持本机路径复制、去重副本命名、循环拦截、剪贴板读取与上传大小/越界校验', async () => {
    const ws = await createTempDir();
    const srcDir = path.join(ws, 'pkg');
    const nestedDir = path.join(srcDir, 'nested');
    const dstDir = path.join(ws, 'dest');
    await mkdir(nestedDir, { recursive: true });
    await mkdir(dstDir, { recursive: true });
    await writeFile(path.join(srcDir, 'a.txt'), 'content-a', 'utf8');
    await writeFile(path.join(srcDir, '.env'), 'KEY=1', 'utf8');
    await writeFile(path.join(nestedDir, 'b.txt'), 'content-b', 'utf8');

    const service = createSidebarFileOpsService({
      workspaceFiles: () => ({ scopeOf: async () => ({ workspaceRoot: ws }) }),
      readOsClipboard: async () => ({ paths: [path.join(srcDir, 'a.txt')], supported: true }),
      maxUploadBytes: 16,
    });

    // clipboard() 统一正斜杠路径
    expect(await service.clipboard()).toEqual({
      ok: true,
      paths: [toPosixSlash(path.join(srcDir, 'a.txt'))],
      supported: true,
    });

    // 同目录复制文件与点文件 -> 自动生成不重名副本
    const copy1 = await service.paste({
      sessionId: 's1',
      targetDir: srcDir,
      source: 'paths',
      paths: [path.join(srcDir, 'a.txt'), path.join(srcDir, '.env')],
    });
    expect(copy1.ok).toBe(true);
    if (copy1.ok) {
      expect(copy1.items.map((item) => path.basename(item.destPath))).toEqual([
        'a copy.txt',
        '.env copy',
      ]);
    }

    const copy2 = await service.paste({
      sessionId: 's1',
      targetDir: srcDir,
      source: 'paths',
      paths: [path.join(srcDir, 'a.txt')],
    });
    expect(copy2.ok).toBe(true);
    if (copy2.ok) expect(path.basename(copy2.items[0]?.destPath ?? '')).toBe('a copy 2.txt');

    // 把目录粘贴到自身或自身子目录 -> 拦截循环
    expect(
      await service.paste({
        sessionId: 's1',
        targetDir: srcDir,
        source: 'paths',
        paths: [srcDir],
      }),
    ).toMatchObject({ ok: false, status: 400, error: 'self-descendant-cycle' });

    expect(
      await service.paste({
        sessionId: 's1',
        targetDir: nestedDir,
        source: 'paths',
        paths: [srcDir],
      }),
    ).toMatchObject({ ok: false, status: 400, error: 'self-descendant-cycle' });

    // 复制整个嵌套文件夹到目标目录
    const copyFolder = await service.paste({
      sessionId: 's1',
      targetDir: dstDir,
      source: 'paths',
      paths: [srcDir],
    });
    expect(copyFolder.ok).toBe(true);
    expect(await readFile(path.join(dstDir, 'pkg', 'nested', 'b.txt'), 'utf8')).toBe('content-b');

    // 系统剪贴板粘贴
    const osPaste = await service.paste({
      sessionId: 's1',
      targetDir: dstDir,
      source: 'os-clipboard',
    });
    expect(osPaste.ok).toBe(true);
    expect(await readFile(path.join(dstDir, 'a.txt'), 'utf8')).toBe('content-a');

    // 上传模式：正好达到上限成功，且重名顶级目录自动改名
    const exactUpload = await service.paste({
      sessionId: 's1',
      targetDir: dstDir,
      source: 'upload',
      files: [
        { relativePath: 'up/hello.txt', contentBase64: Buffer.from('01234567').toString('base64') },
        { relativePath: 'up/world.txt', contentBase64: Buffer.from('89abcdef').toString('base64') },
      ],
    });
    expect(exactUpload.ok).toBe(true);
    expect(await readFile(path.join(dstDir, 'up', 'hello.txt'), 'utf8')).toBe('01234567');
    expect(await readFile(path.join(dstDir, 'up', 'world.txt'), 'utf8')).toBe('89abcdef');

    const conflictUpload = await service.paste({
      sessionId: 's1',
      targetDir: dstDir,
      source: 'upload',
      files: [
        { relativePath: 'up/second.txt', contentBase64: Buffer.from('second').toString('base64') },
      ],
    });
    expect(conflictUpload.ok).toBe(true);
    expect(await readFile(path.join(dstDir, 'up copy', 'second.txt'), 'utf8')).toBe('second');

    // 上传模式：总字节数超过 maxUploadBytes 拦截且不落盘
    expect(
      await service.paste({
        sessionId: 's1',
        targetDir: dstDir,
        source: 'upload',
        files: [
          {
            relativePath: 'big/part1.txt',
            contentBase64: Buffer.from('123456789').toString('base64'),
          },
          {
            relativePath: 'big/part2.txt',
            contentBase64: Buffer.from('12345678').toString('base64'),
          },
        ],
      }),
    ).toMatchObject({ ok: false, status: 413, error: 'too-large' });
    await expect(lstat(path.join(dstDir, 'big'))).rejects.toMatchObject({ code: 'ENOENT' });

    // 上传模式：路径越界、空文件列表、非法项
    expect(
      await service.paste({
        sessionId: 's1',
        targetDir: dstDir,
        source: 'upload',
        files: [
          { relativePath: '../escape.txt', contentBase64: Buffer.from('x').toString('base64') },
        ],
      }),
    ).toMatchObject({ ok: false, status: 400, error: 'invalid-path' });
    expect(
      await service.paste({ sessionId: 's1', targetDir: dstDir, source: 'upload', files: [] }),
    ).toMatchObject({ ok: false, status: 400, error: 'empty-clipboard' });
    expect(
      await service.paste({ sessionId: 's1', targetDir: dstDir, source: 'upload', files: ['bad'] }),
    ).toMatchObject({ ok: false, status: 400, error: 'invalid-request' });

    // 其他 paste 错误分支：空路径列表、缺失源、非目录 targetDir、无效载荷
    expect(
      await service.paste({ sessionId: 's1', targetDir: dstDir, source: 'paths', paths: [] }),
    ).toMatchObject({ ok: false, status: 400, error: 'empty-clipboard' });
    expect(
      await service.paste({
        sessionId: 's1',
        targetDir: dstDir,
        source: 'paths',
        paths: [path.join(ws, 'nonexistent.txt')],
      }),
    ).toMatchObject({ ok: false, status: 404, error: 'not-found' });
    expect(
      await service.paste({
        sessionId: 's1',
        targetDir: path.join(srcDir, 'a.txt'),
        source: 'paths',
        paths: [path.join(srcDir, 'a.txt')],
      }),
    ).toMatchObject({ ok: false, status: 400, error: 'not-directory' });
    expect(
      await service.paste({ sessionId: 's1', targetDir: dstDir, source: 'unknown' }),
    ).toMatchObject({ ok: false, status: 400, error: 'invalid-request' });
  });
});

describe('os-clipboard 输出解析与多平台读取', () => {
  it('parseUriListToPaths 精确解码路径数组并覆盖注释、空行、空格/中文百分号编码、CRLF、localhost 与非法 URI', () => {
    const input = [
      '# Nautilus file list comment',
      '',
      '   ',
      'file:///tmp/hello%20world.txt',
      '  file:///tmp/%E4%B8%AD%E6%96%87/%E6%96%87%E6%A1%A3%201.md  ',
      'file://localhost/tmp/local%20file.txt',
      'https://example.com/ignored.txt',
      'plain-not-uri',
      'file://%ZZ',
      'file:///tmp/%E0%A4%A',
      '# trailing comment',
    ].join('\r\n');

    expect(parseUriListToPaths(input)).toEqual([
      '/tmp/hello world.txt',
      '/tmp/中文/文档 1.md',
      '/tmp/local file.txt',
    ]);

    expect(parseUriListToPaths('')).toEqual([]);
    expect(parseUriListToPaths('# only comment\n\n')).toEqual([]);
  });

  it('readOsClipboardPaths 解析 Windows、macOS、Linux 回退链与不支持平台', async () => {
    // Windows：数组、单字符串、空输出、非法 JSON、异常
    const winExec = vi.fn(async () => ({ stdout: '["C:\\\\a.txt","C:\\\\dir",123,"  "]' }));
    expect(await readOsClipboardPaths({ platform: 'win32', execFile: winExec })).toEqual({
      paths: ['C:\\a.txt', 'C:\\dir'],
      supported: true,
    });
    expect(winExec).toHaveBeenCalledWith('powershell.exe', expect.any(Array), expect.any(Object));

    expect(
      await readOsClipboardPaths({
        platform: 'win32',
        execFile: async () => ({ stdout: '"C:\\\\single.txt"' }),
      }),
    ).toEqual({ paths: ['C:\\single.txt'], supported: true });

    expect(
      await readOsClipboardPaths({
        platform: 'win32',
        execFile: async () => ({ stdout: 'not-json' }),
      }),
    ).toEqual({ paths: [], supported: true });

    expect(
      await readOsClipboardPaths({
        platform: 'win32',
        execFile: async () => {
          throw new Error('powershell failed');
        },
      }),
    ).toEqual({ paths: [], supported: true });

    // macOS：正常与异常
    const macExec = vi.fn(async () => ({ stdout: '["/tmp/one.txt"]' }));
    expect(await readOsClipboardPaths({ platform: 'darwin', execFile: macExec })).toEqual({
      paths: ['/tmp/one.txt'],
      supported: true,
    });
    expect(macExec).toHaveBeenCalledWith('osascript', expect.any(Array), expect.any(Object));

    expect(
      await readOsClipboardPaths({
        platform: 'darwin',
        execFile: async () => {
          throw new Error('osascript failed');
        },
      }),
    ).toEqual({ paths: [], supported: true });

    // Linux：wl-paste 缺失回退到 xclip
    const linuxCalls: string[] = [];
    const linuxFallback = await readOsClipboardPaths({
      platform: 'linux',
      execFile: async (cmd) => {
        linuxCalls.push(cmd);
        if (cmd === 'wl-paste') {
          const err = new Error('not found') as Error & { code: string };
          err.code = 'ENOENT';
          throw err;
        }
        return { stdout: 'file:///tmp/from%20xclip.txt\n' };
      },
    });
    expect(linuxCalls).toEqual(['wl-paste', 'xclip']);
    expect(linuxFallback).toEqual({ paths: ['/tmp/from xclip.txt'], supported: true });

    // Linux：wl-paste 与 xclip 均缺失 -> supported: false
    const linuxNone = await readOsClipboardPaths({
      platform: 'linux',
      execFile: async () => {
        const err = new Error('not found') as Error & { code: string };
        err.code = 'ENOENT';
        throw err;
      },
    });
    expect(linuxNone).toEqual({ paths: [], supported: false });

    // Linux：命令存在但剪贴板无 URI（非 ENOENT 报错）-> supported: true
    const linuxEmpty = await readOsClipboardPaths({
      platform: 'linux',
      execFile: async (cmd) => {
        if (cmd === 'wl-paste') throw new Error('clipboard empty');
        const err = new Error('not found') as Error & { code: string };
        err.code = 'ENOENT';
        throw err;
      },
    });
    expect(linuxEmpty).toEqual({ paths: [], supported: true });

    // 不支持的平台不调用子进程
    const unsupportedExec = vi.fn();
    expect(await readOsClipboardPaths({ platform: 'freebsd', execFile: unsupportedExec })).toEqual({
      paths: [],
      supported: false,
    });
    expect(unsupportedExec).not.toHaveBeenCalled();
  });
});
