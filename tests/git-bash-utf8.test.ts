// Git Bash UTF-8 环境变量注入与终端桥接纯函数测试。
import { describe, expect, it } from 'vitest';

import {
  installTerminalUtf8Bridge,
  resolveGitBashUtf8Env,
  type TerminalSubprocessLike,
} from '../src/git-bash-utf8.ts';

describe('resolveGitBashUtf8Env', () => {
  it('Windows 上缺少有效区域设置时补全 LANG=C.UTF-8', () => {
    expect(
      resolveGitBashUtf8Env({
        platform: 'win32',
        explicitEnv: { DSH_SESSION_ID: 's1' },
        baseEnv: { PATH: 'C:\\Windows' },
      }),
    ).toEqual({
      DSH_SESSION_ID: 's1',
      LANG: 'C.UTF-8',
    });

    expect(
      resolveGitBashUtf8Env({
        platform: 'win32',
        explicitEnv: undefined,
        baseEnv: {},
      }),
    ).toEqual({ LANG: 'C.UTF-8' });
  });

  it('将父环境或 dshEnv 中的空值、C 或 POSIX 提升为 LANG=C.UTF-8', () => {
    expect(
      resolveGitBashUtf8Env({
        platform: 'win32',
        explicitEnv: { FOO: '1' },
        baseEnv: { LANG: 'C' },
      }),
    ).toEqual({ FOO: '1', LANG: 'C.UTF-8' });

    expect(
      resolveGitBashUtf8Env({
        platform: 'win32',
        explicitEnv: { FOO: '1' },
        baseEnv: { lang: 'POSIX' },
      }),
    ).toEqual({ FOO: '1', LANG: 'C.UTF-8' });

    expect(
      resolveGitBashUtf8Env({
        platform: 'win32',
        explicitEnv: {},
        baseEnv: { LANG: '   ' },
      }),
    ).toEqual({ LANG: 'C.UTF-8' });
  });

  it('按大小写无关保留已有的有效 LANG、LC_ALL、LC_CTYPE 及显式 undefined 墓碑', () => {
    const explicitChinese = { lang: 'zh_CN.UTF-8' };
    expect(
      resolveGitBashUtf8Env({
        platform: 'win32',
        explicitEnv: explicitChinese,
        baseEnv: {},
      }),
    ).toBe(explicitChinese);

    const explicitTombstone = { LANG: undefined, FOO: '1' };
    expect(
      resolveGitBashUtf8Env({
        platform: 'win32',
        explicitEnv: explicitTombstone,
        baseEnv: { LANG: 'C' },
      }),
    ).toBe(explicitTombstone);

    const explicitOther = { FOO: '1' };
    expect(
      resolveGitBashUtf8Env({
        platform: 'win32',
        explicitEnv: explicitOther,
        baseEnv: { Lc_All: 'en_US.UTF-8' },
      }),
    ).toBe(explicitOther);

    expect(
      resolveGitBashUtf8Env({
        platform: 'win32',
        explicitEnv: explicitOther,
        dshEnv: { lc_ctype: 'C.UTF-8' },
        baseEnv: {},
      }),
    ).toBe(explicitOther);

    expect(
      resolveGitBashUtf8Env({
        platform: 'win32',
        explicitEnv: explicitOther,
        baseEnv: { LANG: 'en_US.UTF-8' },
      }),
    ).toBe(explicitOther);
  });

  it('非 Windows 平台保持原样透传', () => {
    const explicit = { FOO: '1' };
    expect(
      resolveGitBashUtf8Env({
        platform: 'linux',
        explicitEnv: explicit,
        baseEnv: {},
      }),
    ).toBe(explicit);

    expect(
      resolveGitBashUtf8Env({
        platform: 'darwin',
        explicitEnv: undefined,
        baseEnv: {},
      }),
    ).toBeUndefined();
  });
});

describe('installTerminalUtf8Bridge', () => {
  it('包装原型方法 spawnTerminal 注入 LANG=C.UTF-8，并在 dispose 后洁净还原', () => {
    const calls: Array<Record<string, string | undefined> | undefined> = [];
    class FakeSubprocess implements TerminalSubprocessLike {
      spawnTerminal(spec: { readonly env?: Record<string, string | undefined> }) {
        calls.push(spec.env);
        return 'ok';
      }
    }
    const subprocess = new FakeSubprocess();
    const original = subprocess.spawnTerminal;

    const dispose = installTerminalUtf8Bridge(subprocess, {
      platform: 'win32',
      baseEnv: {},
    });
    expect(subprocess.spawnTerminal).not.toBe(original);

    subprocess.spawnTerminal({ env: { DSH_SESSION_ID: 's1' } });
    subprocess.spawnTerminal({ env: { LANG: 'zh_CN.UTF-8' } });
    expect(calls).toEqual([{ DSH_SESSION_ID: 's1', LANG: 'C.UTF-8' }, { LANG: 'zh_CN.UTF-8' }]);

    dispose();
    // 幂等二次 dispose
    dispose();
    expect(subprocess.spawnTerminal).toBe(original);
    expect(Object.hasOwn(subprocess, 'spawnTerminal')).toBe(false);

    subprocess.spawnTerminal({ env: { DSH_SESSION_ID: 's2' } });
    expect(calls[2]).toEqual({ DSH_SESSION_ID: 's2' });
  });

  it('不可写对象、被二层改写或非 Windows 平台时安全降级', () => {
    const calls: Array<Record<string, string | undefined> | undefined> = [];
    const subprocess: TerminalSubprocessLike = {
      spawnTerminal(spec) {
        calls.push(spec.env);
        return 'ok';
      },
    };
    const original = subprocess.spawnTerminal;

    // 非 Windows 不包装
    const noopLinux = installTerminalUtf8Bridge(subprocess, { platform: 'linux', baseEnv: {} });
    expect(subprocess.spawnTerminal).toBe(original);
    noopLinux();

    // 二层覆盖时不误还原第三方包装
    const dispose = installTerminalUtf8Bridge(subprocess, { platform: 'win32', baseEnv: {} });
    const thirdParty = () => 'third-party';
    subprocess.spawnTerminal = thirdParty;
    dispose();
    expect(subprocess.spawnTerminal).toBe(thirdParty);

    // 不可写时静默跳过
    const frozen = Object.freeze({
      spawnTerminal: original,
    });
    const noopFrozen = installTerminalUtf8Bridge(frozen, { platform: 'win32', baseEnv: {} });
    expect(frozen.spawnTerminal).toBe(original);
    noopFrozen();
  });
});
