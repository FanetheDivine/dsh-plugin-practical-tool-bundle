// 重启行纯函数单元测试：验证端口推导、重启计划组装、桌面运行时判定与重复请求窗口边界。
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  DUPLICATE_WINDOW,
  isDesktopRuntime,
  isDuplicateRequest,
  listeningPort,
  type RestartState,
  restartPlan,
  type WebServerLike,
} from '../src/restart/index.ts';

/** 构造固定 origin 的最小 webServer 输入。 */
function webServerOf(origin: string): WebServerLike {
  return { getOrigin: () => origin };
}

describe('listeningPort', () => {
  it('显式端口优先于协议默认端口', () => {
    expect(listeningPort(webServerOf('http://127.0.0.1:4310'))).toBe(4310);
    expect(listeningPort(webServerOf('https://example.test:8443'))).toBe(8443);
    expect(listeningPort(webServerOf('http://127.0.0.1:9000/app/'))).toBe(9000);
  });

  it('省略端口或显式写协议默认端口时按协议返回 80 / 443', () => {
    expect(listeningPort(webServerOf('http://localhost'))).toBe(80);
    expect(listeningPort(webServerOf('http://localhost:80'))).toBe(80);
    expect(listeningPort(webServerOf('https://example.test'))).toBe(443);
    expect(listeningPort(webServerOf('https://example.test:443'))).toBe(443);
  });

  it('支持 IPv6 origin 的显式与默认端口', () => {
    expect(listeningPort(webServerOf('http://[::1]:5050'))).toBe(5050);
    expect(listeningPort(webServerOf('http://[::1]'))).toBe(80);
    expect(listeningPort(webServerOf('https://[::1]'))).toBe(443);
  });

  it('origin 不是合法 URL 时抛出 TypeError', () => {
    expect(() => listeningPort(webServerOf(''))).toThrow(TypeError);
    expect(() => listeningPort(webServerOf('not-a-url'))).toThrow(TypeError);
    expect(() => listeningPort(webServerOf('://bad'))).toThrow(TypeError);
  });
});

describe('restartPlan', () => {
  it('从 argv、cwd、端口与日志路径组装计划并规范化入口路径', () => {
    const entry = path.join('bin', 'dsh.mjs');
    const customCwd = path.join('workspace', 'app');
    const logPath = path.join('logs', 'restart.log');
    const argv = ['node', entry, 'serve', '--port', '4310'];

    const plan = restartPlan(webServerOf('http://127.0.0.1:4310'), {
      argv,
      cwd: customCwd,
      logPath,
    });

    expect(plan).toEqual({
      binPath: path.resolve(entry),
      args: ['serve', '--port', '4310'],
      cwd: customCwd,
      port: 4310,
      logPath,
    });

    // 修改原 argv 不影响已生成的计划参数
    argv.push('--mutated');
    expect(plan.args).toEqual(['serve', '--port', '4310']);
  });

  it('省略 cwd 时回退到 process.cwd()，无附加参数时 args 为空数组', () => {
    const entry = path.resolve('entry.mjs');
    const plan = restartPlan(webServerOf('https://example.test'), {
      argv: ['node', entry],
      logPath: path.join('logs', 'restart.log'),
    });

    expect(plan).toEqual({
      binPath: entry,
      args: [],
      cwd: process.cwd(),
      port: 443,
      logPath: path.join('logs', 'restart.log'),
    });
  });

  it('保留含空格、空串与特殊字符的命令行参数', () => {
    const plan = restartPlan(webServerOf('http://127.0.0.1:3000'), {
      argv: ['node', 'cli.mjs', '--label', '', 'hello world'],
      cwd: 'work',
      logPath: 'restart.log',
    });

    expect(plan.args).toEqual(['--label', '', 'hello world']);
  });

  it('argv 缺少入口脚本时抛错，非法 origin 透传 TypeError', () => {
    const server = webServerOf('http://127.0.0.1:4310');
    expect(() => restartPlan(server, { argv: [], logPath: 'restart.log' })).toThrow(
      'process.argv has no entry script',
    );
    expect(() => restartPlan(server, { argv: ['node'], logPath: 'restart.log' })).toThrow(
      'process.argv has no entry script',
    );
    expect(() =>
      restartPlan(webServerOf('bad-origin'), {
        argv: ['node', 'dsh.mjs'],
        logPath: 'restart.log',
      }),
    ).toThrow(TypeError);
  });
});

describe('isDesktopRuntime', () => {
  it('versions.electron 为字符串且 ELECTRON_RUN_AS_NODE 严格等于 1 时判为桌面', () => {
    expect(isDesktopRuntime({ electron: '41.0.0' }, { ELECTRON_RUN_AS_NODE: '1' })).toBe(true);
    expect(isDesktopRuntime({ electron: '' }, { ELECTRON_RUN_AS_NODE: '1' })).toBe(true);
  });

  it('缺少 electron 版本或环境变量非严格 1 时判为网页', () => {
    expect(isDesktopRuntime({}, { ELECTRON_RUN_AS_NODE: '1' })).toBe(false);
    expect(isDesktopRuntime({ electron: undefined }, { ELECTRON_RUN_AS_NODE: '1' })).toBe(false);
    expect(isDesktopRuntime({ electron: '41.0.0' }, {})).toBe(false);
    expect(isDesktopRuntime({ electron: '41.0.0' }, { ELECTRON_RUN_AS_NODE: '0' })).toBe(false);
    expect(isDesktopRuntime({ electron: '41.0.0' }, { ELECTRON_RUN_AS_NODE: 'true' })).toBe(false);
    expect(isDesktopRuntime({ electron: '41.0.0' }, { ELECTRON_RUN_AS_NODE: '' })).toBe(false);
    expect(isDesktopRuntime({ electron: '41.0.0' }, { ELECTRON_RUN_AS_NODE: '1 ' })).toBe(false);
  });
});

describe('isDuplicateRequest', () => {
  const fresh: RestartState = { requested: false, desktopRequestedAt: 0 };

  it('网页模式仅看 requested 标志，不受桌面时间戳与时间流逝影响', () => {
    expect(isDuplicateRequest(fresh, false, 1000)).toBe(false);
    expect(isDuplicateRequest({ requested: false, desktopRequestedAt: 1000 }, false, 1000)).toBe(
      false,
    );
    expect(
      isDuplicateRequest(
        { requested: true, desktopRequestedAt: 0 },
        false,
        1000 + DUPLICATE_WINDOW * 100,
      ),
    ).toBe(true);
  });

  it('桌面模式未受理时放行，不受网页 requested 标志影响', () => {
    expect(isDuplicateRequest(fresh, true, 1)).toBe(false);
    expect(isDuplicateRequest({ requested: true, desktopRequestedAt: 0 }, true, 1)).toBe(false);
  });

  it('桌面模式在窗口内拒绝、达到窗口边界及之后放行，时钟回拨保持拒绝', () => {
    const state: RestartState = { requested: false, desktopRequestedAt: 1000 };
    expect(isDuplicateRequest(state, true, 1000)).toBe(true);
    expect(isDuplicateRequest(state, true, 1000 + DUPLICATE_WINDOW - 1)).toBe(true);
    expect(isDuplicateRequest(state, true, 1000 + DUPLICATE_WINDOW)).toBe(false);
    expect(isDuplicateRequest(state, true, 1000 + DUPLICATE_WINDOW + 5000)).toBe(false);
    expect(isDuplicateRequest(state, true, 500)).toBe(true);
  });
});
