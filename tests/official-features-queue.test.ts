// 串行队列测试：以显式异步栅栏验证顺序执行、不重叠、并发最终态与失败隔离。
import { describe, expect, it } from 'vitest';

import { createSerialQueue } from '../src/official-features/queue.ts';

/** 构造可手动放行的异步栅栏。 */
function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

describe('createSerialQueue', () => {
  it('按提交顺序执行，前一个未放行时不提前启动后续任务', async () => {
    const queue = createSerialQueue();
    const order: string[] = [];
    let active = 0;
    let maxActive = 0;
    const gateA = createGate();
    const gateB = createGate();

    const job = (name: string, gate?: ReturnType<typeof createGate>) => async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      order.push(`${name}:start`);
      if (gate !== undefined) await gate.promise;
      order.push(`${name}:end`);
      active -= 1;
      return name;
    };

    const pA = queue.run(job('a', gateA));
    const pB = queue.run(job('b', gateB));
    const pC = queue.run(job('c'));

    await Promise.resolve();
    expect(order).toEqual(['a:start']);

    gateA.release();
    await pA;
    await Promise.resolve();
    expect(order).toEqual(['a:start', 'a:end', 'b:start']);

    gateB.release();
    const results = await Promise.all([pA, pB, pC]);
    expect(order).toEqual(['a:start', 'a:end', 'b:start', 'b:end', 'c:start', 'c:end']);
    expect(maxActive).toBe(1);
    expect(results).toEqual(['a', 'b', 'c']);
  });

  it('并发提交时最终状态等于最后一次提交', async () => {
    const queue = createSerialQueue();
    const gate = createGate();
    let state = 'off';

    const first = queue.run(async () => {
      await gate.promise;
      state = 'a';
    });
    const second = queue.run(async () => {
      state = 'b';
    });

    gate.release();
    await Promise.all([first, second]);
    expect(state).toBe('b');
  });

  it('前一个任务失败不影响后续任务，各自拿到自己的结果', async () => {
    const queue = createSerialQueue();
    const first = queue.run(async () => {
      throw new Error('boom');
    });
    const second = queue.run(async () => 'ok');
    await expect(first).rejects.toThrow('boom');
    await expect(second).resolves.toBe('ok');
  });
});
