// 重启按钮纯状态机与请求错误处理测试：阶段迁移、桌面与浏览器文案映射及错误码解析。
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  dialogChoiceAction,
  dialogTitleKey,
  dialogVisible,
  overlayTextKey,
  overlayTitleKey,
  RestartError,
  type RestartPhase,
  requestRestart,
  restartErrorKey,
  restartRequest,
  transitionPhase,
} from '../src/client/restart.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('阶段迁移', () => {
  it('点击按钮打开确认对话框并区分取消与确认分支', async () => {
    const request = vi.fn(async () => ({ ok: true }));
    let phase: RestartPhase = 'idle';

    phase = transitionPhase(phase, { type: 'open' });
    expect(phase).toBe('confirm');
    expect(dialogVisible(phase)).toBe(true);
    expect(dialogTitleKey(phase, false)).toBe('restart.confirmTitle');

    phase = transitionPhase(phase, dialogChoiceAction('cancel'));
    expect(phase).toBe('idle');
    expect(dialogVisible(phase)).toBe(false);
    expect(request).not.toHaveBeenCalled();

    await requestRestart(request);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('api/dsh-practical-tools/restart', 'POST');
    expect(transitionPhase('confirm', dialogChoiceAction('confirm'))).toBe('restarting');
  });

  it('慢速等待与失败迁移保持正确阶段与桌面/网页文案映射', () => {
    expect(transitionPhase('restarting', { type: 'slow' })).toBe('slow');
    expect(transitionPhase('restarting', { type: 'fail' })).toBe('failed');
    expect(transitionPhase('failed', { type: 'reset' })).toBe('idle');
    expect(dialogTitleKey('confirm', true)).toBe('restart.desktopConfirmTitle');
    expect(overlayTitleKey('restarting', true)).toBe('restart.desktopRestarting');
    expect(overlayTitleKey('restarting', false)).toBe('restart.restarting');
    expect(overlayTextKey('slow', true)).toBe('restart.desktopSlowText');
    expect(overlayTextKey('slow', false)).toBe('restart.slowText');
  });
});

describe('失败文案与请求错误解析', () => {
  it('按错误码选择文案键，未知值与空值使用通用文案', () => {
    expect(restartErrorKey('restart-pending')).toBe('restart.error.duplicate');
    expect(restartErrorKey('helper-failed')).toBe('restart.error.helper');
    expect(restartErrorKey('restart-failed')).toBe('restart.error.unknown');
    expect(restartErrorKey('something-new')).toBe('restart.error.unknown');
    expect(restartErrorKey(undefined)).toBe('restart.error.unknown');
  });

  it('路由失败时抛出带错误码的 RestartError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          { ok: false, error: 'restart-pending', message: 'a restart has already been requested' },
          { status: 409 },
        ),
      ),
    );
    const failure = await restartRequest('api/dsh-practical-tools/restart', 'POST').catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(RestartError);
    expect((failure as RestartError).code).toBe('restart-pending');
  });

  it('回答不是 JSON 或网络异常时错误码为空', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('bad gateway', { status: 502 })),
    );
    const httpFailure = await restartRequest('api/dsh-practical-tools/restart', 'POST').catch(
      (error: unknown) => error,
    );
    expect(httpFailure).toBeInstanceOf(RestartError);
    expect((httpFailure as RestartError).code).toBeUndefined();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );
    await expect(restartRequest('api/dsh-practical-tools/restart', 'POST')).rejects.toThrow(
      'network down',
    );
  });
});
