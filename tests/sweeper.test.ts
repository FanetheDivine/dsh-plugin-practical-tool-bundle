// 清理会话单元测试：聚焦 createSweepHandler 的参数校验、去重、keepIds、延后删除、错误分类、超上限截断与隔离目录删除边界。
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createSweepHandler } from '../src/sweeper/index.ts';
import type { Context } from '../src/types.ts';

/** 可编程的 Workspace registry 假实现。 */
class FakeRegistry {
  readonly archived = new Set<string>();
  readonly archiveCalls: string[] = [];
  readonly errors = new Map<string, unknown>();
  /** 归档成功后调用，用来模拟前端释放会话。 */
  onArchive?: (id: string) => void;

  async archiveSession(id: string): Promise<void> {
    this.archiveCalls.push(id);
    if (this.errors.has(id)) {
      throw this.errors.get(id);
    }
    this.archived.add(id);
    this.onArchive?.(id);
  }

  get archivedSessionIds(): Iterable<string> {
    return this.archived;
  }
}

/** 构造只暴露 get 能力的宿主上下文。 */
function hostCtx(options: {
  registry?: FakeRegistry;
  sessions?: { get?(id: string): unknown };
}): Context {
  return {
    get(name: string) {
      if (name === 'workspaceRegistry') return options.registry;
      if (name === 'sessions') return options.sessions;
      return undefined;
    },
  } as unknown as Context;
}

/** 单次清理调用的解析结果。 */
interface SweepAnswer {
  status: number;
  body: Record<string, unknown>;
}

/** 用 JSON 对象调用清理处理函数。 */
async function sweep(
  handler: (request: Request) => Promise<Response>,
  body: unknown,
): Promise<SweepAnswer> {
  const response = await handler(
    new Request('http://localhost/sweep', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

/** 用原始文本调用清理处理函数，测试非法 JSON 路径。 */
async function sweepRaw(
  handler: (request: Request) => Promise<Response>,
  rawBody: string,
): Promise<SweepAnswer> {
  const response = await handler(
    new Request('http://localhost/sweep', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: rawBody,
    }),
  );
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

/** 在临时目录下创建会话日志目录并返回路径。 */
async function makeLog(sessionsRoot: string, bucket: string, id: string): Promise<string> {
  const dir = join(sessionsRoot, bucket, id);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'log.jsonl'), '{}\n');
  return dir;
}

/** 检查路径是否存在。 */
async function exists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

describe('createSweepHandler', () => {
  let sessionsRoot: string;

  beforeEach(async () => {
    sessionsRoot = await mkdtemp(join(tmpdir(), 'dsh-sweeper-'));
  });

  afterEach(async () => {
    await rm(sessionsRoot, { recursive: true, force: true });
  });

  describe('请求体与服务前置校验', () => {
    it('非法 JSON、顶层非对象或 ids 非数组均返回 400', async () => {
      const handler = createSweepHandler(hostCtx({ registry: new FakeRegistry() }), sessionsRoot);

      const broken = await sweepRaw(handler, '{broken');
      expect(broken.status).toBe(400);
      expect(broken.body.ok).toBe(false);

      for (const invalid of [null, [], 'ids', 123, {}, { ids: 's1' }, { ids: null }]) {
        const result = await sweep(handler, invalid);
        expect(result.status).toBe(400);
        expect(result.body.ok).toBe(false);
      }
    });

    it('参数校验早于 registry 校验：无 registry 时非法请求体仍返回 400', async () => {
      const handler = createSweepHandler(hostCtx({}), sessionsRoot);
      const result = await sweep(handler, { ids: 'not-array' });
      expect(result.status).toBe(400);
      expect(result.body.ok).toBe(false);
    });

    it('workspaceRegistry 缺失时返回 503 且不触碰磁盘目录', async () => {
      const log = await makeLog(sessionsRoot, 'cwd-a', 'session-1');
      const handler = createSweepHandler(hostCtx({}), sessionsRoot);

      const { status, body } = await sweep(handler, { ids: ['session-1'] });

      expect(status).toBe(503);
      expect(body.ok).toBe(false);
      expect(await exists(log)).toBe(true);
    });
  });

  describe('归档、去重、非法 id 与超上限截断', () => {
    it('归档有效会话并跨多个桶目录删除全部日志，未归档目录与普通文件保留', async () => {
      const registry = new FakeRegistry();
      const targetA = await makeLog(sessionsRoot, 'cwd-a', 's_1.2-a');
      const targetB = await makeLog(sessionsRoot, 'cwd-b', 's_1.2-a');
      const singleChar = await makeLog(sessionsRoot, 'cwd-a', '0');
      const untouched = await makeLog(sessionsRoot, 'cwd-a', 'session-2');
      const rootFile = join(sessionsRoot, 'README.txt');
      const bucketFile = join(sessionsRoot, 'cwd-a', 'note.txt');
      await writeFile(rootFile, 'keep');
      await writeFile(bucketFile, 'keep');

      const handler = createSweepHandler(hostCtx({ registry }), sessionsRoot);
      const { status, body } = await sweep(handler, { ids: ['s_1.2-a', '0'] });

      expect(status).toBe(200);
      expect(body).toEqual({
        ok: true,
        archived: 2,
        deleted: 2,
        skipped: 0,
        deferred: 0,
        failed: 0,
        reasons: {},
        archivedIds: ['s_1.2-a', '0'],
        deletedIds: ['s_1.2-a', '0'],
        skippedIds: [],
        failedIds: [],
      });
      expect(await exists(targetA)).toBe(false);
      expect(await exists(targetB)).toBe(false);
      expect(await exists(singleChar)).toBe(false);
      expect(await exists(untouched)).toBe(true);
      expect(await exists(rootFile)).toBe(true);
      expect(await exists(bucketFile)).toBe(true);
    });

    it('重复有效 id 只归档一次，重复非法 id 在 failed 中去重', async () => {
      const registry = new FakeRegistry();
      await makeLog(sessionsRoot, 'cwd-a', 'dup-1');
      const handler = createSweepHandler(hostCtx({ registry }), sessionsRoot);

      const { body } = await sweep(handler, {
        ids: ['dup-1', 'dup-1', 'bad id', 'bad id', 42, '42'],
      });

      // '42' 是合法 id，数字 42 被转为字符串 '42' 计入 failed，不与合法 id 混淆归档结果
      expect(registry.archiveCalls).toEqual(['dup-1', '42']);
      expect(body.archived).toBe(2);
      expect(body.archivedIds).toEqual(['dup-1', '42']);
      expect(body.failed).toBe(2);
      expect(body.failedIds).toEqual(['bad id', '42']);
    });

    it('路径穿越、前导标点、含斜杠/空白与非字符串 id 全部计入 failed', async () => {
      const registry = new FakeRegistry();
      const handler = createSweepHandler(hostCtx({ registry }), sessionsRoot);

      const { body } = await sweep(handler, {
        ids: [
          '../escape',
          'a..b',
          'a/b',
          'a\\b',
          '.hidden',
          '-dash',
          '_under',
          '',
          'bad id',
          42,
          null,
          true,
        ],
      });

      expect(registry.archiveCalls).toEqual([]);
      expect(body).toMatchObject({ archived: 0, deleted: 0, skipped: 0, deferred: 0, failed: 12 });
      expect(body.failedIds).toEqual([
        '../escape',
        'a..b',
        'a/b',
        'a\\b',
        '.hidden',
        '-dash',
        '_under',
        '',
        'bad id',
        '42',
        'null',
        'true',
      ]);
    });

    it('超过 MAX_IDS(5000) 的尾部有效与非法 id 全部截断忽略', async () => {
      const registry = new FakeRegistry();
      const handler = createSweepHandler(hostCtx({ registry }), sessionsRoot);
      const ids: unknown[] = Array.from({ length: 5000 }, (_, i) => `s-${i}`);
      ids.push('s-5000', '../over-limit', 9999);

      const { status, body } = await sweep(handler, { ids });

      expect(status).toBe(200);
      expect(body).toMatchObject({
        archived: 5000,
        deleted: 0,
        skipped: 0,
        deferred: 0,
        failed: 0,
      });
      expect(registry.archiveCalls).toHaveLength(5000);
      expect(registry.archived.has('s-4999')).toBe(true);
      expect(registry.archived.has('s-5000')).toBe(false);
    });
  });

  describe('keepIds 保护与延后删除边界', () => {
    it('keepIds 跳过归档阶段与删除阶段，且不重复计数', async () => {
      const registry = new FakeRegistry();
      registry.archived.add('already-archived');
      registry.archived.add('both-listed');
      const keptNew = await makeLog(sessionsRoot, 'cwd-a', 'new-kept');
      const keptOld = await makeLog(sessionsRoot, 'cwd-a', 'already-archived');
      const keptBoth = await makeLog(sessionsRoot, 'cwd-a', 'both-listed');
      const handler = createSweepHandler(hostCtx({ registry }), sessionsRoot);

      const { body } = await sweep(handler, {
        ids: ['new-kept', 'both-listed'],
        keepIds: ['new-kept', 'already-archived', 'both-listed', 123, null],
      });

      expect(registry.archiveCalls).toEqual([]);
      expect(body).toMatchObject({ archived: 0, deleted: 0, skipped: 3, deferred: 0, failed: 0 });
      expect(body.skippedIds).toEqual(['new-kept', 'both-listed', 'already-archived']);
      const reasons = body.reasons as Record<string, string>;
      expect(reasons['new-kept']).toBe('kept: shown in the main view');
      expect(reasons['both-listed']).toBe('kept: shown in the main view');
      expect(await exists(keptNew)).toBe(true);
      expect(await exists(keptOld)).toBe(true);
      expect(await exists(keptBoth)).toBe(true);
    });

    it('keepIds 非数组时安全退化为空集合', async () => {
      const registry = new FakeRegistry();
      const log = await makeLog(sessionsRoot, 'cwd-a', 'session-1');
      const handler = createSweepHandler(hostCtx({ registry }), sessionsRoot);

      const { body } = await sweep(handler, { ids: ['session-1'], keepIds: 'session-1' });

      expect(body).toMatchObject({ archived: 1, deleted: 1, skipped: 0, failed: 0 });
      expect(await exists(log)).toBe(false);
    });

    it('内存持有已归档会话时计入 deferred 并保留日志；同时在 keepIds 中时优先计入 skipped', async () => {
      const registry = new FakeRegistry();
      registry.archived.add('live-only');
      registry.archived.add('live-and-kept');
      const liveLog = await makeLog(sessionsRoot, 'cwd-a', 'live-only');
      const keptLog = await makeLog(sessionsRoot, 'cwd-a', 'live-and-kept');
      const handler = createSweepHandler(
        hostCtx({
          registry,
          sessions: { get: (id) => ({ id }) },
        }),
        sessionsRoot,
      );

      const { body } = await sweep(handler, { ids: [], keepIds: ['live-and-kept'] });

      expect(body).toMatchObject({ archived: 0, deleted: 0, skipped: 1, deferred: 1, failed: 0 });
      expect(body.skippedIds).toEqual(['live-and-kept']);
      expect(await exists(liveLog)).toBe(true);
      expect(await exists(keptLog)).toBe(true);
    });

    it('请求发起时内存持有会话、归档释放后仍凭初始快照延后删除', async () => {
      const registry = new FakeRegistry();
      const live = new Set(['session-1']);
      const log = await makeLog(sessionsRoot, 'cwd-a', 'session-1');
      registry.onArchive = (id) => live.delete(id);
      const handler = createSweepHandler(
        hostCtx({
          registry,
          sessions: { get: (id) => (live.has(id) ? { id } : undefined) },
        }),
        sessionsRoot,
      );

      const { body } = await sweep(handler, { ids: ['session-1'] });

      expect(body).toMatchObject({ archived: 1, deleted: 0, skipped: 0, deferred: 1, failed: 0 });
      expect(await exists(log)).toBe(true);
    });

    it('sessions 服务缺少 get 方法时不报错并正常删除', async () => {
      const registry = new FakeRegistry();
      const log = await makeLog(sessionsRoot, 'cwd-a', 'session-1');
      const handler = createSweepHandler(hostCtx({ registry, sessions: {} }), sessionsRoot);

      const { body } = await sweep(handler, { ids: ['session-1'] });

      expect(body).toMatchObject({ archived: 1, deleted: 1, deferred: 0, failed: 0 });
      expect(await exists(log)).toBe(false);
    });
  });

  describe('归档错误分类与磁盘边界', () => {
    it('按错误类型分流 active、unknown 与其他异常，部分失败不阻断后续 id', async () => {
      const registry = new FakeRegistry();
      const activeByName = Object.assign(new Error('busy'), {
        name: 'WorkspaceActiveSessionError',
        activity: { step: 'tool-call' },
      });
      const activeByCode = { code: 'workspace/session-active', message: 'streaming' };
      const activeFallback = { name: 'WorkspaceActiveSessionError' };
      const unknownErr = Object.assign(new Error('missing'), {
        name: 'WorkspaceUnknownSessionError',
      });
      const fatalErr = new TypeError('disk full');

      registry.errors.set('act-name', activeByName);
      registry.errors.set('act-code', activeByCode);
      registry.errors.set('act-fallback', activeFallback);
      registry.errors.set('unknown-1', unknownErr);
      registry.errors.set('fatal-err', fatalErr);
      registry.errors.set('fatal-primitive', 'raw-failure');

      const okLog = await makeLog(sessionsRoot, 'cwd-a', 'ok-session');
      const handler = createSweepHandler(hostCtx({ registry }), sessionsRoot);

      const { body } = await sweep(handler, {
        ids: [
          'act-name',
          'act-code',
          'act-fallback',
          'unknown-1',
          'fatal-err',
          'fatal-primitive',
          'ok-session',
        ],
      });

      expect(body).toMatchObject({
        ok: true,
        archived: 1,
        deleted: 1,
        skipped: 3,
        deferred: 0,
        failed: 2,
      });
      expect(body.archivedIds).toEqual(['ok-session']);
      expect(body.deletedIds).toEqual(['ok-session']);
      expect(body.skippedIds).toEqual(['act-name', 'act-code', 'act-fallback']);
      expect(body.failedIds).toEqual(['fatal-err', 'fatal-primitive']);

      const reasons = body.reasons as Record<string, string>;
      expect(reasons['act-name']).toBe('active: {"step":"tool-call"}');
      expect(reasons['act-code']).toBe('active: "streaming"');
      expect(reasons['act-fallback']).toBe('active: "running"');
      expect(reasons['unknown-1']).toBeUndefined();
      expect(reasons['fatal-err']).toBe('failed: TypeError: disk full');
      expect(reasons['fatal-primitive']).toBe('failed: undefined: undefined');
      expect(await exists(okLog)).toBe(false);
    });

    it('ids 为空仍清理已归档目录，无对应目录时不计入 deleted，非法 archivedSessionIds 被忽略', async () => {
      const registry = new FakeRegistry();
      registry.archived.add('has-log');
      registry.archived.add('no-log');
      registry.archived.add('../escape');
      registry.archived.add('bad..id');
      const log = await makeLog(sessionsRoot, 'cwd-a', 'has-log');
      const handler = createSweepHandler(hostCtx({ registry }), sessionsRoot);

      const { body } = await sweep(handler, { ids: [] });

      expect(body).toEqual({
        ok: true,
        archived: 0,
        deleted: 1,
        skipped: 0,
        deferred: 0,
        failed: 0,
        reasons: {},
        archivedIds: [],
        deletedIds: ['has-log'],
        skippedIds: [],
        failedIds: [],
      });
      expect(await exists(log)).toBe(false);
    });

    it('sessionsRoot 不存在时安全跳过删除并完成归档', async () => {
      const registry = new FakeRegistry();
      const missingRoot = join(sessionsRoot, 'non-existent-root');
      const handler = createSweepHandler(hostCtx({ registry }), missingRoot);

      const { status, body } = await sweep(handler, { ids: ['session-1'] });

      expect(status).toBe(200);
      expect(body).toMatchObject({ archived: 1, deleted: 0, skipped: 0, deferred: 0, failed: 0 });
      expect(registry.archived.has('session-1')).toBe(true);
    });
  });
});
