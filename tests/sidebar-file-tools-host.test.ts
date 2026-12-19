/**
 * 右侧文件栏增强文本读写服务单元测试：覆盖保存载荷校验、Node 兜底文件系统、
 * 版本乐观锁冲突、`HostFsLike` 适配器协议、大小与非 UTF-8 边界以及异常映射。
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createNodeFsFallback,
  createSidebarFileIoService,
  type HostFsInfoLike,
  type HostFsLike,
  type HostFsTargetLike,
  type HostFsWriteIntent,
  MAX_EDITABLE_BYTES,
  parseFileWriteRequest,
} from '../src/sidebar-file-tools/file-io.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

/** 创建隔离临时目录并在每条用例结束后彻底清理。 */
async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-sft-io-'));
  tempDirs.push(dir);
  return dir;
}

/** 构造带结构化错误码的 Error 实例。 */
function codedError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

describe('parseFileWriteRequest', () => {
  it('解析最小有效载荷与完整可选字段（含空内容）', () => {
    expect(parseFileWriteRequest({ path: 'a.yaml', content: 'x: 1' })).toEqual({
      sessionId: undefined,
      path: 'a.yaml',
      content: 'x: 1',
      expectedVersion: undefined,
      force: undefined,
    });
    expect(
      parseFileWriteRequest({
        sessionId: 'sess-1',
        path: 'notes.md',
        content: '',
        expectedVersion: 'v1',
        force: true,
      }),
    ).toEqual({
      sessionId: 'sess-1',
      path: 'notes.md',
      content: '',
      expectedVersion: 'v1',
      force: true,
    });
  });

  it('拒绝非对象、空路径与字段类型不合法的载荷', () => {
    expect(parseFileWriteRequest(null)).toBeUndefined();
    expect(parseFileWriteRequest(undefined)).toBeUndefined();
    expect(parseFileWriteRequest('raw')).toBeUndefined();
    expect(parseFileWriteRequest([])).toBeUndefined();
    expect(parseFileWriteRequest({ path: '', content: 'x' })).toBeUndefined();
    expect(parseFileWriteRequest({ path: '   ', content: 'x' })).toBeUndefined();
    expect(parseFileWriteRequest({ path: 123, content: 'x' })).toBeUndefined();
    expect(parseFileWriteRequest({ path: 'a.yaml', content: 123 })).toBeUndefined();
    expect(parseFileWriteRequest({ path: 'a.yaml', content: 'x', sessionId: 1 })).toBeUndefined();
    expect(
      parseFileWriteRequest({ path: 'a.yaml', content: 'x', expectedVersion: 42 }),
    ).toBeUndefined();
    expect(parseFileWriteRequest({ path: 'a.yaml', content: 'x', force: 'yes' })).toBeUndefined();
  });
});

describe('createNodeFsFallback', () => {
  it('解析路径、返回文件与目录元数据，并在缺失或父级非目录时返回 undefined', async () => {
    const dir = await createTempDir();
    const file = path.join(dir, 'hello.txt');
    await writeFile(file, 'hello', 'utf8');

    const fallback = createNodeFsFallback();
    const target = await fallback.resolve('hello.txt', { cwd: dir });
    expect(target).toEqual({ targetKey: file, displayPath: file });
    expect(fallback.processPath(target)).toBe(file);

    const fileInfo = await fallback.stat(target);
    expect(fileInfo).toBeDefined();
    expect(fileInfo?.type).toBe('file');
    expect(fileInfo?.size).toBe(5);
    expect(fileInfo?.version).toBeTruthy();

    const dirInfo = await fallback.stat(await fallback.resolve(dir));
    expect(dirInfo?.type).toBe('directory');

    const missingInfo = await fallback.stat(await fallback.resolve(path.join(dir, 'missing.txt')));
    expect(missingInfo).toBeUndefined();

    const underFileInfo = await fallback.stat(await fallback.resolve(path.join(file, 'child.txt')));
    expect(underFileInfo).toBeUndefined();
  });

  it('读取合法 UTF-8 文本并对非法 UTF-8 字节序列抛出 FS_NOT_TEXT', async () => {
    const dir = await createTempDir();
    const utf8File = path.join(dir, 'utf8.txt');
    const badUtf8File = path.join(dir, 'bad.bin');
    await writeFile(utf8File, '你好，世界\n', 'utf8');
    await writeFile(badUtf8File, Buffer.from([0xff, 0xfe, 0x80, 0x81]));

    const fallback = createNodeFsFallback();
    expect(await fallback.readText(await fallback.resolve(utf8File))).toBe('你好，世界\n');
    await expect(fallback.readText(await fallback.resolve(badUtf8File))).rejects.toMatchObject({
      code: 'FS_NOT_TEXT',
    });
  });

  it('在 replaceIfVersion 匹配时原子写入，在版本过期或目标缺失时抛出 FS_STALE_VERSION', async () => {
    const dir = await createTempDir();
    const file = path.join(dir, 'doc.txt');
    await writeFile(file, 'v1', 'utf8');

    const fallback = createNodeFsFallback();
    const target = await fallback.resolve(file);
    const initial = await fallback.stat(target);
    expect(initial).toBeDefined();
    if (initial === undefined) return;

    const updated = await fallback.writeText(target, 'v2-updated', {
      kind: 'replaceIfVersion',
      version: initial.version,
    });
    expect(updated.version).toBeTruthy();
    expect(updated.version).not.toBe(initial.version);
    expect(await readFile(file, 'utf8')).toBe('v2-updated');

    await expect(
      fallback.writeText(target, 'stale', {
        kind: 'replaceIfVersion',
        version: initial.version,
      }),
    ).rejects.toMatchObject({ code: 'FS_STALE_VERSION' });
    expect(await readFile(file, 'utf8')).toBe('v2-updated');

    const missingTarget = await fallback.resolve(path.join(dir, 'gone.txt'));
    await expect(
      fallback.writeText(missingTarget, 'x', {
        kind: 'replaceIfVersion',
        version: 'v0',
      }),
    ).rejects.toMatchObject({ code: 'FS_STALE_VERSION' });
  });
});

describe('createSidebarFileIoService（本地文件系统与边界）', () => {
  it('默认最大编辑字节上限为 4 MiB', () => {
    expect(MAX_EDITABLE_BYTES).toBe(4 * 1024 * 1024);
  });

  it('支持工作区内相对路径与工作区外绝对路径读写、版本乐观锁与 force 覆盖', async () => {
    const workspaceDir = await createTempDir();
    const outsideDir = await createTempDir();
    const insideFile = path.join(workspaceDir, 'config.yaml');
    const outsideFile = path.join(outsideDir, 'notes.txt');
    await writeFile(insideFile, 'mode: 开发\n', 'utf8');
    await writeFile(outsideFile, 'outside-v1\n', 'utf8');

    const io = createSidebarFileIoService({
      fs: () => undefined,
      workspaceFiles: () => ({
        async scopeOf(sessionId) {
          return sessionId === 'sess-1' ? { workspaceRoot: workspaceDir } : undefined;
        },
      }),
    });

    const readInside = await io.read('sess-1', 'config.yaml');
    expect(readInside.ok).toBe(true);
    if (!readInside.ok) return;
    expect(readInside.absolutePath).toBe(insideFile);
    expect(readInside.text).toBe('mode: 开发\n');
    expect(readInside.bytes).toBe(Buffer.byteLength('mode: 开发\n', 'utf8'));

    // 匹配 expectedVersion 保存成功
    const saveOk = await io.write({
      sessionId: 'sess-1',
      path: 'config.yaml',
      content: 'mode: prod\n',
      expectedVersion: readInside.version,
    });
    expect(saveOk.ok).toBe(true);
    if (!saveOk.ok) return;
    expect(saveOk.absolutePath).toBe(insideFile);
    expect(saveOk.bytes).toBe(Buffer.byteLength('mode: prod\n', 'utf8'));
    expect(await readFile(insideFile, 'utf8')).toBe('mode: prod\n');

    // 携带过期 expectedVersion 触发 409 冲突并返回最新 currentVersion
    const conflict = await io.write({
      sessionId: 'sess-1',
      path: 'config.yaml',
      content: 'mode: stale\n',
      expectedVersion: readInside.version,
    });
    expect(conflict).toEqual({
      ok: false,
      status: 409,
      error: 'conflict',
      message: 'File was modified externally',
      currentVersion: saveOk.version,
    });
    expect(await readFile(insideFile, 'utf8')).toBe('mode: prod\n');

    // force: true 忽略过期版本并覆盖
    const forced = await io.write({
      sessionId: 'sess-1',
      path: 'config.yaml',
      content: 'mode: forced\n',
      expectedVersion: readInside.version,
      force: true,
    });
    expect(forced.ok).toBe(true);
    expect(await readFile(insideFile, 'utf8')).toBe('mode: forced\n');

    // 未携带 expectedVersion 直接保存覆盖
    const unconditional = await io.write({
      sessionId: 'sess-1',
      path: 'config.yaml',
      content: 'mode: direct\n',
    });
    expect(unconditional.ok).toBe(true);
    expect(await readFile(insideFile, 'utf8')).toBe('mode: direct\n');

    // 工作区外绝对路径允许读写
    const readOut = await io.read('sess-1', outsideFile);
    expect(readOut.ok).toBe(true);
    if (!readOut.ok) return;
    expect(readOut.text).toBe('outside-v1\n');

    const saveOut = await io.write({
      sessionId: 'sess-1',
      path: outsideFile,
      content: 'outside-v2\n',
      expectedVersion: readOut.version,
    });
    expect(saveOut.ok).toBe(true);
    expect(await readFile(outsideFile, 'utf8')).toBe('outside-v2\n');
  });

  it('scopeOf 抛出异常或未命中会话时仍可读写绝对路径', async () => {
    const dir = await createTempDir();
    const file = path.join(dir, 'standalone.txt');
    await writeFile(file, 'ok', 'utf8');

    const io = createSidebarFileIoService({
      fs: () => undefined,
      workspaceFiles: () => ({
        async scopeOf() {
          throw new Error('scope lookup failed');
        },
      }),
    });

    const readRes = await io.read('sess-err', file);
    expect(readRes.ok).toBe(true);
    if (readRes.ok) expect(readRes.text).toBe('ok');

    const writeRes = await io.write({ sessionId: 'sess-err', path: file, content: 'next' });
    expect(writeRes.ok).toBe(true);
    expect(await readFile(file, 'utf8')).toBe('next');
  });

  it('拦截非法路径、含 NUL 二进制文件、非法 UTF-8 文件、目录、缺失文件与大小上下限', async () => {
    const dir = await createTempDir();
    const nulBinFile = path.join(dir, 'nul.dat');
    const badUtf8File = path.join(dir, 'bad-utf8.dat');
    const exactFile = path.join(dir, 'exact.txt');
    const overFile = path.join(dir, 'over.txt');
    await writeFile(nulBinFile, Buffer.from([0x61, 0x00, 0x62]));
    await writeFile(badUtf8File, Buffer.from([0xff, 0xfe, 0xfd]));
    await writeFile(exactFile, 'a'.repeat(16), 'utf8');
    await writeFile(overFile, 'a'.repeat(17), 'utf8');

    const io = createSidebarFileIoService({
      fs: () => undefined,
      workspaceFiles: () => undefined,
      maxBytes: 16,
    });

    // 非法路径与载荷
    expect(await io.read(undefined, '')).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-request',
    });
    expect(await io.read(undefined, '   ')).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-request',
    });
    expect(await io.read(undefined, 'a\0b.txt')).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-request',
    });
    expect(await io.write({ path: 'a\0b.txt', content: 'hi' })).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-request',
    });
    expect(await io.write(null)).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid-request',
    });

    // 二进制与非 UTF-8 拒绝
    expect(await io.read(undefined, nulBinFile)).toMatchObject({
      ok: false,
      status: 415,
      error: 'not-text',
    });
    expect(await io.read(undefined, badUtf8File)).toMatchObject({
      ok: false,
      status: 415,
      error: 'not-text',
    });

    // 目录与缺失文件
    expect(await io.read(undefined, dir)).toMatchObject({
      ok: false,
      status: 422,
      error: 'not-regular-file',
    });
    expect(await io.write({ path: dir, content: 'x' })).toMatchObject({
      ok: false,
      status: 422,
      error: 'not-regular-file',
    });
    expect(await io.read(undefined, path.join(dir, 'nope.txt'))).toMatchObject({
      ok: false,
      status: 404,
      error: 'not-found',
    });
    expect(await io.write({ path: path.join(dir, 'nope.txt'), content: 'x' })).toMatchObject({
      ok: false,
      status: 404,
      error: 'not-found',
    });

    // 精确等于 maxBytes 成功，超出 1 字节（含多字节 UTF-8）拒绝
    const exactRead = await io.read(undefined, exactFile);
    expect(exactRead.ok).toBe(true);
    if (exactRead.ok) expect(exactRead.bytes).toBe(16);

    const exactWrite = await io.write({ path: exactFile, content: 'b'.repeat(16) });
    expect(exactWrite.ok).toBe(true);

    expect(await io.read(undefined, overFile)).toMatchObject({
      ok: false,
      status: 413,
      error: 'too-large',
    });
    expect(await io.write({ path: exactFile, content: '中'.repeat(6) })).toMatchObject({
      ok: false,
      status: 413,
      error: 'too-large',
    });
  });
});

describe('createSidebarFileIoService（HostFsLike 适配器协议与异常映射）', () => {
  /** 构造受控的 HostFsLike 适配器以验证服务对宿主 fs 的调用与错误映射。 */
  function createHostFsStub(overrides: Partial<HostFsLike> = {}) {
    const defaultTarget: HostFsTargetLike = {
      targetKey: 'k:/ws/app.ts',
      displayPath: '/ws/app.ts',
    };
    const defaultInfo: HostFsInfoLike = {
      version: 'v1',
      type: 'file',
      size: 4,
    };
    const stub: HostFsLike = {
      resolve: vi.fn(async () => defaultTarget),
      processPath: vi.fn((target) => target.displayPath),
      stat: vi.fn(async () => defaultInfo),
      readText: vi.fn(async () => 'code'),
      writeText: vi.fn(async () => ({ version: 'v2' })),
      ...overrides,
    };
    return stub;
  }

  it('透传 cwd、signal、写入意图与 danger-full-access 沙箱策略（含无工作区时回退父目录）', async () => {
    const writeCalls: Array<{
      expected: HostFsWriteIntent | undefined;
      policy: { readonly mode: 'danger-full-access'; readonly workspaceRoot: string } | undefined;
    }> = [];
    const fsStub = createHostFsStub({
      resolve: vi.fn(async (targetPath, opts) => ({
        targetKey: `key:${targetPath}`,
        displayPath: opts?.cwd ? path.posix.join(opts.cwd, targetPath) : targetPath,
      })),
      writeText: vi.fn(async (_target, _content, expected, _signal, sandboxPolicy) => {
        writeCalls.push({ expected, policy: sandboxPolicy });
        return { version: `v${writeCalls.length + 1}` };
      }),
    });

    const io = createSidebarFileIoService({
      fs: () => fsStub,
      workspaceFiles: () => ({
        async scopeOf(sessionId) {
          return sessionId === 's1' ? { workspaceRoot: '/workspace' } : undefined;
        },
      }),
    });

    const controller = new AbortController();
    const res1 = await io.write(
      { sessionId: 's1', path: 'src/a.ts', content: 'hi', expectedVersion: 'v1' },
      controller.signal,
    );
    expect(res1).toEqual({
      ok: true,
      absolutePath: '/workspace/src/a.ts',
      version: 'v2',
      bytes: 2,
    });
    expect(fsStub.resolve).toHaveBeenCalledWith('src/a.ts', {
      cwd: '/workspace',
      signal: controller.signal,
    });

    // 无工作区时 sandboxPolicy.workspaceRoot 回退到目标父目录，force: true 时 expected 为 undefined
    const res2 = await io.write({
      path: '/other/dir/b.ts',
      content: 'ok',
      expectedVersion: 'v1',
      force: true,
    });
    expect(res2.ok).toBe(true);

    expect(writeCalls).toEqual([
      {
        expected: { kind: 'replaceIfVersion', version: 'v1' },
        policy: { mode: 'danger-full-access', workspaceRoot: '/workspace' },
      },
      {
        expected: undefined,
        policy: { mode: 'danger-full-access', workspaceRoot: '/other/dir' },
      },
    ]);
  });

  it('在 stat 未返回 size 时仍按读取后的 UTF-8 字节数校验上限，并拒绝 type 为 other 的目标', async () => {
    const fsNoSize = createHostFsStub({
      stat: vi.fn(async () => ({ version: 'v1', type: 'file' })),
      readText: vi.fn(async () => '123456789'),
    });
    const ioLimit = createSidebarFileIoService({
      fs: () => fsNoSize,
      workspaceFiles: () => undefined,
      maxBytes: 8,
    });
    expect(await ioLimit.read(undefined, '/ws/big.txt')).toMatchObject({
      ok: false,
      status: 413,
      error: 'too-large',
    });

    const fsOther = createHostFsStub({
      stat: vi.fn(async () => ({ version: 'v1', type: 'other' })),
    });
    const ioOther = createSidebarFileIoService({
      fs: () => fsOther,
      workspaceFiles: () => undefined,
    });
    expect(await ioOther.read(undefined, '/dev/fifo')).toMatchObject({
      ok: false,
      status: 422,
      error: 'not-regular-file',
    });
    expect(await ioOther.write({ path: '/dev/fifo', content: 'x' })).toMatchObject({
      ok: false,
      status: 422,
      error: 'not-regular-file',
    });
  });

  it('准确映射 read 路径上的各类宿主异常码', async () => {
    const cases: ReadonlyArray<readonly [unknown, number, string]> = [
      [codedError('FS_NOT_TEXT', 'binary'), 415, 'not-text'],
      [codedError('ENOENT', 'missing'), 404, 'not-found'],
      [codedError('FS_NOT_FOUND', 'missing host'), 404, 'not-found'],
      [codedError('EACCES', 'denied'), 403, 'permission-denied'],
      [codedError('EPERM', 'perm'), 403, 'permission-denied'],
      [codedError('FS_PERMISSION_DENIED', 'sandbox'), 403, 'permission-denied'],
      [codedError('FS_TOO_LARGE', 'huge'), 413, 'too-large'],
      ['unexpected failure', 500, 'read-failed'],
    ];

    for (const [thrown, expectedStatus, expectedError] of cases) {
      const io = createSidebarFileIoService({
        fs: () =>
          createHostFsStub({
            readText: vi.fn(async () => {
              throw thrown;
            }),
          }),
        workspaceFiles: () => undefined,
      });
      const res = await io.read(undefined, '/ws/file.txt');
      expect(res).toMatchObject({
        ok: false,
        status: expectedStatus,
        error: expectedError,
      });
    }
  });

  it('准确映射 write 路径上的冲突与各类宿主异常码（含回查最新版本号失败兜底）', async () => {
    // 1. FS_STALE_VERSION 回查最新 stat 成功
    let statCalls = 0;
    const ioConflict = createSidebarFileIoService({
      fs: () =>
        createHostFsStub({
          stat: vi.fn(async () => {
            statCalls += 1;
            return { version: statCalls === 1 ? 'v1' : 'v9', type: 'file', size: 4 };
          }),
          writeText: vi.fn(async () => {
            throw codedError('FS_STALE_VERSION', 'stale');
          }),
        }),
      workspaceFiles: () => undefined,
    });
    expect(
      await ioConflict.write({ path: '/ws/a.ts', content: 'x', expectedVersion: 'v1' }),
    ).toEqual({
      ok: false,
      status: 409,
      error: 'conflict',
      message: 'File was modified externally',
      currentVersion: 'v9',
    });

    // 2. FS_STALE_VERSION 回查最新 stat 抛出异常时 currentVersion 为 undefined
    let statThrowCalls = 0;
    const ioConflictNoStat = createSidebarFileIoService({
      fs: () =>
        createHostFsStub({
          stat: vi.fn(async () => {
            statThrowCalls += 1;
            if (statThrowCalls === 1) return { version: 'v1', type: 'file', size: 4 };
            throw new Error('stat failed');
          }),
          writeText: vi.fn(async () => {
            throw codedError('FS_STALE_VERSION', 'stale');
          }),
        }),
      workspaceFiles: () => undefined,
    });
    expect(
      await ioConflictNoStat.write({ path: '/ws/a.ts', content: 'x', expectedVersion: 'v1' }),
    ).toEqual({
      ok: false,
      status: 409,
      error: 'conflict',
      message: 'File was modified externally',
      currentVersion: undefined,
    });

    // 3. 其他错误码映射
    const writeCases: ReadonlyArray<readonly [unknown, number, string]> = [
      [codedError('ENOENT', 'gone'), 404, 'not-found'],
      [codedError('FS_NOT_FOUND', 'gone'), 404, 'not-found'],
      [codedError('EACCES', 'denied'), 403, 'permission-denied'],
      [codedError('EPERM', 'perm'), 403, 'permission-denied'],
      [codedError('EROFS', 'readonly'), 403, 'permission-denied'],
      [codedError('FS_PERMISSION_DENIED', 'sandbox'), 403, 'permission-denied'],
      [new Error('disk full'), 500, 'write-failed'],
    ];

    for (const [thrown, expectedStatus, expectedError] of writeCases) {
      const io = createSidebarFileIoService({
        fs: () =>
          createHostFsStub({
            writeText: vi.fn(async () => {
              throw thrown;
            }),
          }),
        workspaceFiles: () => undefined,
      });
      const res = await io.write({ path: '/ws/a.ts', content: 'x' });
      expect(res).toMatchObject({
        ok: false,
        status: expectedStatus,
        error: expectedError,
      });
    }
  });
});
