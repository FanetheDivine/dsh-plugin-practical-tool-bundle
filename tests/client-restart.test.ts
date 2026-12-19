/**
 * 重启按钮前端纯逻辑测试：验证状态机合法与非法转换、对话框与遮罩键映射及错误分类边界。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  dialogChoiceAction,
  dialogTitleKey,
  dialogVisible,
  overlayTextKey,
  overlayTitleKey,
  type RestartAction,
  RestartError,
  type RestartPhase,
  requestRestart,
  requestRestartInfo,
  restartErrorKey,
  restartRequest,
  transitionPhase,
} from '../src/client/restart.tsx';

/** 全部重启阶段。 */
const ALL_PHASES: readonly RestartPhase[] = ['idle', 'confirm', 'restarting', 'slow', 'failed'];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('重启状态机 reducer', () => {
  it('open 仅从 idle 进入 confirm，其余阶段保持不变', () => {
    expect(transitionPhase('idle', { type: 'open' })).toBe('confirm');
    for (const phase of ['confirm', 'restarting', 'slow', 'failed'] as const) {
      expect(transitionPhase(phase, { type: 'open' })).toBe(phase);
    }
  });

  it('cancel 在 restarting 阶段被忽略，其余阶段均回到 idle', () => {
    expect(transitionPhase('restarting', { type: 'cancel' })).toBe('restarting');
    for (const phase of ['idle', 'confirm', 'slow', 'failed'] as const) {
      expect(transitionPhase(phase, { type: 'cancel' })).toBe('idle');
    }
  });

  it('accept、slow、fail、reset 从任意阶段收敛到对应目标阶段', () => {
    const cases: ReadonlyArray<readonly [RestartAction, RestartPhase]> = [
      [{ type: 'accept' }, 'restarting'],
      [{ type: 'slow' }, 'slow'],
      [{ type: 'fail' }, 'failed'],
      [{ type: 'reset' }, 'idle'],
    ];
    for (const [action, expected] of cases) {
      for (const phase of ALL_PHASES) {
        expect(transitionPhase(phase, action)).toBe(expected);
      }
    }
  });

  it('dialogChoiceAction 将确认与取消映射到对应动作并驱动正确迁移', () => {
    expect(dialogChoiceAction('confirm')).toEqual({ type: 'accept' });
    expect(dialogChoiceAction('cancel')).toEqual({ type: 'cancel' });

    expect(transitionPhase('confirm', dialogChoiceAction('confirm'))).toBe('restarting');
    expect(transitionPhase('confirm', dialogChoiceAction('cancel'))).toBe('idle');
    expect(transitionPhase('failed', dialogChoiceAction('confirm'))).toBe('restarting');
    expect(transitionPhase('failed', dialogChoiceAction('cancel'))).toBe('idle');
    expect(transitionPhase('restarting', dialogChoiceAction('cancel'))).toBe('restarting');
  });
});

describe('阶段展示与文案键映射', () => {
  it('dialogVisible 仅在 confirm 与 failed 阶段为真', () => {
    expect(dialogVisible('idle')).toBe(false);
    expect(dialogVisible('confirm')).toBe(true);
    expect(dialogVisible('restarting')).toBe(false);
    expect(dialogVisible('slow')).toBe(false);
    expect(dialogVisible('failed')).toBe(true);
  });

  it('dialogTitleKey 区分失败态与桌面/网页确认态', () => {
    expect(dialogTitleKey('failed', false)).toBe('restart.failedTitle');
    expect(dialogTitleKey('failed', true)).toBe('restart.failedTitle');
    expect(dialogTitleKey('confirm', false)).toBe('restart.confirmTitle');
    expect(dialogTitleKey('confirm', true)).toBe('restart.desktopConfirmTitle');
  });

  it('overlayTitleKey 与 overlayTextKey 覆盖重启中与超时在桌面/网页的四种组合', () => {
    expect(overlayTitleKey('restarting', false)).toBe('restart.restarting');
    expect(overlayTitleKey('restarting', true)).toBe('restart.desktopRestarting');
    expect(overlayTitleKey('slow', false)).toBe('restart.slowTitle');
    expect(overlayTitleKey('slow', true)).toBe('restart.desktopSlowTitle');

    expect(overlayTextKey('restarting', false)).toBe('restart.restartingHint');
    expect(overlayTextKey('restarting', true)).toBe('restart.desktopRestartingHint');
    expect(overlayTextKey('slow', false)).toBe('restart.slowText');
    expect(overlayTextKey('slow', true)).toBe('restart.desktopSlowText');
  });
});

describe('重启错误分类与请求解析', () => {
  it('restartErrorKey 将已知错误码映射到对应文案键，未知码与空值回落通用文案', () => {
    expect(restartErrorKey('restart-pending')).toBe('restart.error.duplicate');
    expect(restartErrorKey('helper-failed')).toBe('restart.error.helper');
    expect(restartErrorKey('restart-failed')).toBe('restart.error.unknown');
    expect(restartErrorKey('')).toBe('restart.error.unknown');
    expect(restartErrorKey(undefined)).toBe('restart.error.unknown');
  });

  it('RestartError 保留名称、消息与可选错误码', () => {
    const withCode = new RestartError('pending', 'restart-pending');
    expect(withCode.name).toBe('RestartError');
    expect(withCode.message).toBe('pending');
    expect(withCode.code).toBe('restart-pending');

    const withoutCode = new RestartError('network');
    expect(withoutCode.code).toBeUndefined();
  });

  it('requestRestart 与 requestRestartInfo 使用约定路由与 HTTP 方法', async () => {
    const request = vi.fn(async () => ({ ok: true }));
    await requestRestart(request);
    await requestRestartInfo(request);

    expect(request).toHaveBeenNthCalledWith(1, 'api/dsh-practical-tools/restart', 'POST');
    expect(request).toHaveBeenNthCalledWith(2, 'api/dsh-practical-tools/restart/info', 'GET');
  });

  it('restartRequest 在 2xx 成功时返回载荷并附带同源无缓存参数', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ ok: true, pid: 1001, startedAt: 123, runtime: 'web' }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const payload = await restartRequest('api/dsh-practical-tools/restart/info', 'GET');

    expect(payload).toEqual({ ok: true, pid: 1001, startedAt: 123, runtime: 'web' });
    expect(fetchMock).toHaveBeenCalledWith('api/dsh-practical-tools/restart/info', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
    });
  });

  it('restartRequest 在 HTTP 错误或 ok=false 时抛出携带错误码的 RestartError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          { ok: false, error: 'restart-pending', message: 'already pending' },
          { status: 409 },
        ),
      ),
    );
    const conflict = await restartRequest('api/dsh-practical-tools/restart', 'POST').catch(
      (error: unknown) => error,
    );
    expect(conflict).toBeInstanceOf(RestartError);
    expect((conflict as RestartError).code).toBe('restart-pending');
    expect((conflict as RestartError).message).toBe('already pending');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ ok: false, error: 123 }, { status: 200 })),
    );
    const invalidCode = await restartRequest('api/dsh-practical-tools/restart', 'POST').catch(
      (error: unknown) => error,
    );
    expect(invalidCode).toBeInstanceOf(RestartError);
    expect((invalidCode as RestartError).code).toBeUndefined();
    expect((invalidCode as RestartError).message).toBe('HTTP 200');
  });

  it('restartRequest 在非 JSON 响应时抛出错误码为 undefined 的 RestartError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('bad gateway', { status: 502 })),
    );

    const failure = await restartRequest('api/dsh-practical-tools/restart', 'POST').catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(RestartError);
    expect((failure as RestartError).code).toBeUndefined();
    expect((failure as RestartError).message).toBe('HTTP 502');
  });
});
