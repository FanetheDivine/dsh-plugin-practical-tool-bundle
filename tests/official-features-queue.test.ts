// 串行队列测试：用显式 Deferred 异步栅栏验证严格串行、并发收敛与同步/异步异常后队列恢复。
import { describe, expect, it } from 'vitest';

import { createSerialQueue } from '../src/official-features/queue.ts';

/** 显式可控的异步栅栏。 */
interface Deferred<T = void> {
  readonly promise: Promise<T>;
  resolve(value: T | PromiseLike<T>): void;
  reject(reason?: unknown): void;
}

/** 构造一个显式 Deferred 栅栏，替代任何真实延时。 */
function createDeferred<T = void>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** 推进若干轮微任务，确认未放行栅栏前不会抢跑。 */
async function flushMicrotasks(turns = 4): Promise<void> {
  for (let index = 0; index < turns; index += 1) {
    await Promise.resolve();
  }
}

describe('createSerialQueue', () => {
  it('严格按提交顺序串行执行，前序栅栏未放行时后续任务不会启动', async () => {
    const queue = createSerialQueue();
    const order: string[] = [];
    let active = 0;
    let maxActive = 0;

    const startedA = createDeferred();
    const gateA = createDeferred();
    const startedB = createDeferred();
    const gateB = createDeferred();
    const startedC = createDeferred();
    const gateC = createDeferred();

    const enqueue = (label: string, started: Deferred, gate: Deferred) =>
      queue.run(async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        order.push(`${label}:start`);
        started.resolve();
        await gate.promise;
        order.push(`${label}:end`);
        active -= 1;
        return label;
      });

    const pA = enqueue('a', startedA, gateA);
    const pB = enqueue('b', startedB, gateB);
    const pC = enqueue('c', startedC, gateC);

    await startedA.promise;
    await flushMicrotasks();
    expect(order).toEqual(['a:start']);
    expect(active).toBe(1);

    gateA.resolve();
    await startedB.promise;
    await flushMicrotasks();
    expect(order).toEqual(['a:start', 'a:end', 'b:start']);
    expect(active).toBe(1);

    gateB.resolve();
    await startedC.promise;
    await flushMicrotasks();
    expect(order).toEqual(['a:start', 'a:end', 'b:start', 'b:end', 'c:start']);
    expect(active).toBe(1);

    gateC.resolve();
    const results = await Promise.all([pA, pB, pC]);
    expect(order).toEqual(['a:start', 'a:end', 'b:start', 'b:end', 'c:start', 'c:end']);
    expect(maxActive).toBe(1);
    expect(active).toBe(0);
    expect(results).toEqual(['a', 'b', 'c']);
  });

  it('并发提交共享状态时按提交顺序生效，最终状态等于最后一次提交', async () => {
    const queue = createSerialQueue();
    const gateFirst = createDeferred();
    let state = 'off';

    const first = queue.run(async () => {
      await gateFirst.promise;
      state = 'a';
    });
    const second = queue.run(async () => {
      state = 'b';
    });

    await flushMicrotasks();
    expect(state).toBe('off');

    gateFirst.resolve();
    await Promise.all([first, second]);
    expect(state).toBe('b');
  });

  it('前序任务异步拒绝或同步抛错后队列自动恢复，后续任务正常拿到各自结果', async () => {
    const queue = createSerialQueue();
    const gateFail = createDeferred<string>();

    const asyncFail = queue.run(() => gateFail.promise);
    const afterAsyncFail = queue.run(async () => 'ok-after-async');
    const syncFail = queue.run(() => {
      throw new Error('sync-boom');
    });
    const afterSyncFail = queue.run(async () => 'ok-after-sync');

    gateFail.reject(new Error('async-boom'));

    await expect(asyncFail).rejects.toThrow('async-boom');
    await expect(afterAsyncFail).resolves.toBe('ok-after-async');
    await expect(syncFail).rejects.toThrow('sync-boom');
    await expect(afterSyncFail).resolves.toBe('ok-after-sync');

    // 队列排空后再次提交新任务仍可执行
    await expect(queue.run(async () => 'after-drain')).resolves.toBe('after-drain');
  });
});
