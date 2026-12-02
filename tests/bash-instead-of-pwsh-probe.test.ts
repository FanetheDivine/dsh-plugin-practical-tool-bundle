// 引擎探针测试：锁文件、大小、哈希、启动失败与成功。
import { describe, expect, it, vi } from 'vitest';

import { type ProbeIo, probeBashEngine } from '../src/bash-instead-of-pwsh/probe.ts';

/** 锁文件内容。 */
const LOCK = {
  artifact: {
    path: 'engine/win32-x64/rubash.exe',
    sha256: 'a'.repeat(64),
    bytes: 10,
  },
};

/** 默认探针 I/O：全部通过。 */
function fakeIo(overrides: Partial<ProbeIo> = {}): ProbeIo {
  const io: ProbeIo = {
    resolvePackageJson: () => 'C:/pkg/dsh-bash-native/package.json',
    readText: (path) => {
      if (path.endsWith('engine.lock.json')) return JSON.stringify(LOCK);
      throw new Error(`unexpected read: ${path}`);
    },
    statSize: () => 10,
    sha256: () => 'a'.repeat(64),
    run: () => ({ status: 0, stdout: 'rubash 1.5.2', stderr: '' }),
    ...overrides,
  };
  return io;
}

describe('probeBashEngine', () => {
  it('非 Windows 直接不可用', () => {
    const run = vi.fn();
    probeBashEngine(fakeIo({ run }), 'linux');
    expect(run).not.toHaveBeenCalled();
  });

  it('无法解析依赖包', () => {
    const result = probeBashEngine(
      fakeIo({
        resolvePackageJson: () => {
          throw new Error('not found');
        },
      }),
      'win32',
    );
    expect(result.ready).toBe(false);
    expect(result.reason).toContain('cannot resolve dsh-bash-native');
  });

  it('锁文件缺失', () => {
    const result = probeBashEngine(
      fakeIo({
        readText: () => {
          throw new Error('ENOENT');
        },
      }),
      'win32',
    );
    expect(result.ready).toBe(false);
    expect(result.enginePath).toContain('engine.lock.json');
  });

  it('锁记录不合法', () => {
    const result = probeBashEngine(
      fakeIo({ readText: () => JSON.stringify({ artifact: { path: '', sha256: 'x', bytes: 0 } }) }),
      'win32',
    );
    expect(result.ready).toBe(false);
    expect(result.reason).toContain('no usable artifact record');
  });

  it('引擎文件缺失', () => {
    const result = probeBashEngine(fakeIo({ statSize: () => undefined }), 'win32');
    expect(result.ready).toBe(false);
    expect(result.reason).toBe('the packaged engine is missing');
  });

  it('大小不符', () => {
    const result = probeBashEngine(fakeIo({ statSize: () => 11 }), 'win32');
    expect(result.ready).toBe(false);
    expect(result.reason).toContain('11 bytes');
  });

  it('哈希不符', () => {
    const result = probeBashEngine(fakeIo({ sha256: () => 'b'.repeat(64) }), 'win32');
    expect(result.ready).toBe(false);
    expect(result.reason).toContain('hashes to');
  });

  it('启动失败', () => {
    const result = probeBashEngine(
      fakeIo({ run: () => ({ status: null, stdout: '', stderr: '', error: 'EACCES' }) }),
      'win32',
    );
    expect(result.ready).toBe(false);
    expect(result.reason).toContain('could not be run');
  });

  it('退出码非 0', () => {
    const result = probeBashEngine(
      fakeIo({ run: () => ({ status: 1, stdout: '', stderr: 'no' }) }),
      'win32',
    );
    expect(result.ready).toBe(false);
    expect(result.reason).toContain('status 1');
  });

  it('没有输出', () => {
    const result = probeBashEngine(
      fakeIo({ run: () => ({ status: 0, stdout: '  ', stderr: '' }) }),
      'win32',
    );
    expect(result.ready).toBe(false);
    expect(result.reason).toContain('no version output');
  });

  it('全部通过时可用', () => {
    const result = probeBashEngine(fakeIo(), 'win32');
    expect(result.ready).toBe(true);
    expect(result.enginePath).toMatch(/engine[\\/]win32-x64[\\/]rubash\.exe$/);
  });

  it.runIf(process.platform === 'win32')('真实依赖包的引擎通过探针', () => {
    const result = probeBashEngine();
    expect(result.ready).toBe(true);
    expect(result.enginePath).toContain('rubash.exe');
  });
});
