// 本机 Git Bash 探针测试：优先级、注册表/PATH/常见目录发现、WSL 与 rubash 排除及版本校验。
import { describe, expect, it, vi } from 'vitest';

import {
  bashCandidatesFromInstallRoot,
  GIT_BASH_ENV_KEY,
  installRootFromGitExe,
  isExcludedBashPath,
  type ProbeIo,
  probeGitBash,
  validateGitBashVersionOutput,
} from '../src/bash-instead-of-pwsh/probe.ts';

/** 真实 Git for Windows bash --version 样例输出。 */
const GIT_BASH_VERSION =
  'GNU bash, version 5.2.37(1)-release (x86_64-pc-msys)\nCopyright (C) 2022 Free Software Foundation, Inc.';

/** rubash 伪装 MSYS 的 --version 输出样例。 */
const RUBASH_VERSION =
  'GNU bash, version 5.3.20(1)-release (x86_64-pc-msys)\nnote: native Windows build without an MSYS runtime; MSYS identifiers are a compatibility persona only';

/** 默认探针 I/O：无任何候选命中。 */
function fakeIo(overrides: Partial<ProbeIo> = {}): ProbeIo {
  return {
    isFile: () => false,
    readRegistryInstallPaths: () => [],
    findGitOnPath: () => [],
    runVersion: () => ({ status: 0, stdout: GIT_BASH_VERSION, stderr: '' }),
    ...overrides,
  };
}

describe('路径推导与排除规则', () => {
  it('优先从安装根目录生成 bin\\bash.exe，再回退 usr\\bin\\bash.exe', () => {
    expect(bashCandidatesFromInstallRoot('C:\\Program Files\\Git\\')).toEqual([
      'C:\\Program Files\\Git\\bin\\bash.exe',
      'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
    ]);
    expect(bashCandidatesFromInstallRoot('  ')).toEqual([]);
  });

  it('从不同布局的 git.exe 推导安装根目录', () => {
    expect(installRootFromGitExe('C:\\Program Files\\Git\\cmd\\git.exe')).toBe(
      'C:\\Program Files\\Git',
    );
    expect(installRootFromGitExe('D:\\Tools\\Git\\mingw64\\bin\\git.exe')).toBe('D:\\Tools\\Git');
    expect(installRootFromGitExe('D:\\Tools\\Git\\usr\\bin\\git.exe')).toBe('D:\\Tools\\Git');
    expect(installRootFromGitExe('D:\\Tools\\Git\\bin\\git.exe')).toBe('D:\\Tools\\Git');
    expect(installRootFromGitExe('D:\\Random\\git.exe')).toBeUndefined();
  });

  it('排除 WSL bash.exe 与 dsh-bash-native shim', () => {
    expect(isExcludedBashPath('C:\\Windows\\System32\\bash.exe')).toBe(true);
    expect(isExcludedBashPath('C:\\Windows\\SysWOW64\\bash.exe')).toBe(true);
    expect(isExcludedBashPath('C:\\Users\\demo\\AppData\\Local\\Microsoft\\WindowsApps\\bash.exe')).toBe(
      true,
    );
    expect(isExcludedBashPath('C:\\Users\\demo\\AppData\\Local\\dsh-bash-native\\shim\\abc\\bash.exe')).toBe(
      true,
    );
    expect(isExcludedBashPath('C:\\Program Files\\Git\\bin\\bash.exe')).toBe(false);
  });

  it('校验版本输出：接受 MSYS GNU bash，拒绝 rubash 与非 MSYS bash', () => {
    expect(validateGitBashVersionOutput(GIT_BASH_VERSION, '')).toEqual({
      ok: true,
      version: 'GNU bash, version 5.2.37(1)-release (x86_64-pc-msys)',
    });
    expect(validateGitBashVersionOutput(RUBASH_VERSION, '').ok).toBe(false);
    expect(validateGitBashVersionOutput('GNU bash, version 5.2.15(1)-release (x86_64-pc-linux-gnu)', '').ok).toBe(
      false,
    );
    expect(validateGitBashVersionOutput('  ', '').ok).toBe(false);
  });
});

describe('probeGitBash', () => {
  it('非 Windows 直接不可用且不执行外部探针', () => {
    const runVersion = vi.fn();
    const result = probeGitBash(fakeIo({ runVersion }), 'linux');
    expect(result.ready).toBe(false);
    expect(runVersion).not.toHaveBeenCalled();
  });

  it('插件配置 bashPath 优先于环境变量与自动发现，无效时直接失败不回退', () => {
    const custom = 'D:\\CustomGit\\bin\\bash.exe';
    const ok = probeGitBash(
      fakeIo({
        isFile: (p) => p === custom,
        readRegistryInstallPaths: () => ['C:\\Program Files\\Git'],
      }),
      'win32',
      { bashPath: custom, env: { [GIT_BASH_ENV_KEY]: 'E:\\Other\\bin\\bash.exe' } },
    );
    expect(ok).toEqual({
      ready: true,
      bashPath: custom,
      source: 'config',
      version: 'GNU bash, version 5.2.37(1)-release (x86_64-pc-msys)',
    });

    const bad = probeGitBash(
      fakeIo({
        isFile: (p) => p === 'C:\\Program Files\\Git\\bin\\bash.exe',
        readRegistryInstallPaths: () => ['C:\\Program Files\\Git'],
      }),
      'win32',
      { bashPath: 'D:\\Missing\\bash.exe' },
    );
    expect(bad.ready).toBe(false);
    expect(bad.source).toBe('config');
    expect(bad.bashPath).toBe('D:\\Missing\\bash.exe');
  });

  it('环境变量 DSH_GIT_BASH_PATH 优先于自动发现，排除 WSL 路径', () => {
    const fromEnv = 'D:\\EnvGit\\bin\\bash.exe';
    const ok = probeGitBash(
      fakeIo({ isFile: (p) => p === fromEnv }),
      'win32',
      { env: { [GIT_BASH_ENV_KEY]: fromEnv } },
    );
    expect(ok.ready).toBe(true);
    expect(ok.source).toBe('env');
    expect(ok.bashPath).toBe(fromEnv);

    const wsl = probeGitBash(
      fakeIo({ isFile: () => true }),
      'win32',
      { env: { [GIT_BASH_ENV_KEY]: 'C:\\Windows\\System32\\bash.exe' } },
    );
    expect(wsl.ready).toBe(false);
    expect(wsl.reason).toContain('excluded');
  });

  it('按注册表 -> PATH git.exe -> 常见目录顺序发现并优先选 bin\\bash.exe', () => {
    const regBash = 'D:\\RegGit\\bin\\bash.exe';
    const fromReg = probeGitBash(
      fakeIo({
        readRegistryInstallPaths: () => ['D:\\RegGit'],
        findGitOnPath: () => ['E:\\PathGit\\cmd\\git.exe'],
        isFile: (p) => p === regBash || p === 'E:\\PathGit\\bin\\bash.exe',
      }),
      'win32',
      { env: {} },
    );
    expect(fromReg.ready).toBe(true);
    expect(fromReg.source).toBe('registry');
    expect(fromReg.bashPath).toBe(regBash);

    const pathBash = 'E:\\PathGit\\bin\\bash.exe';
    const fromPath = probeGitBash(
      fakeIo({
        findGitOnPath: () => ['E:\\PathGit\\cmd\\git.exe'],
        isFile: (p) => p === pathBash,
      }),
      'win32',
      { env: {} },
    );
    expect(fromPath.ready).toBe(true);
    expect(fromPath.source).toBe('path-git');
    expect(fromPath.bashPath).toBe(pathBash);

    const commonBash = 'C:\\Program Files\\Git\\bin\\bash.exe';
    const fromCommon = probeGitBash(
      fakeIo({
        isFile: (p) => p === commonBash,
      }),
      'win32',
      { env: { ProgramFiles: 'C:\\Program Files' } },
    );
    expect(fromCommon.ready).toBe(true);
    expect(fromCommon.source).toBe('common-path');
    expect(fromCommon.bashPath).toBe(commonBash);
  });

  it('跳过校验失败的候选并继续尝试下一个候选', () => {
    const first = 'D:\\Git\\bin\\bash.exe';
    const second = 'D:\\Git\\usr\\bin\\bash.exe';
    const result = probeGitBash(
      fakeIo({
        readRegistryInstallPaths: () => ['D:\\Git'],
        isFile: (p) => p === first || p === second,
        runVersion: (p) =>
          p === first
            ? { status: 0, stdout: RUBASH_VERSION, stderr: '' }
            : { status: 0, stdout: GIT_BASH_VERSION, stderr: '' },
      }),
      'win32',
      { env: {} },
    );
    expect(result.ready).toBe(true);
    expect(result.bashPath).toBe(second);
  });

  it('全部候选缺失或不可用时给出清晰原因', () => {
    const missing = probeGitBash(fakeIo(), 'win32', { env: {} });
    expect(missing.ready).toBe(false);
    expect(missing.reason).toContain('Git for Windows');

    const bad = probeGitBash(
      fakeIo({
        readRegistryInstallPaths: () => ['D:\\Git'],
        isFile: (p) => p === 'D:\\Git\\bin\\bash.exe',
        runVersion: () => ({ status: 1, stdout: '', stderr: 'broken' }),
      }),
      'win32',
      { env: {} },
    );
    expect(bad.ready).toBe(false);
    expect(bad.reason).toContain('rejected');
    expect(bad.reason).toContain('status 1');
  });

  it.runIf(process.platform === 'win32')('当前 Windows 宿主机可探测到真实 Git Bash', () => {
    const result = probeGitBash();
    expect(result.ready).toBe(true);
    expect(result.bashPath).toMatch(/bash\.exe$/i);
    expect(result.version).toMatch(/GNU bash/i);
  });
});
