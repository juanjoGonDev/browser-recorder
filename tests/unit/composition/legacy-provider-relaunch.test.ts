import { describe, expect, it } from 'vitest';

import {
  LEGACY_PROVIDER_GUARD,
  planLegacyProviderRelaunch,
  relaunchExitCode,
  shouldRelaunchForLegacyProvider,
} from '../../../src/composition/legacy-provider-relaunch.ts';

const FLAG = '--openssl-legacy-provider';

describe('shouldRelaunchForLegacyProvider', () => {
  it('relaunches with no flag and no guard', () => {
    expect(shouldRelaunchForLegacyProvider({ execArgv: [], env: {} })).toBe(
      true,
    );
  });

  it('skips when the flag is in the execution arguments', () => {
    expect(shouldRelaunchForLegacyProvider({ execArgv: [FLAG], env: {} })).toBe(
      false,
    );
  });

  it('skips when the flag is among other NODE_OPTIONS', () => {
    const env = { NODE_OPTIONS: `--max-old-space-size=512 ${FLAG}` };
    expect(shouldRelaunchForLegacyProvider({ execArgv: [], env })).toBe(false);
  });

  it('skips when the guard is exactly 1', () => {
    const env = { [LEGACY_PROVIDER_GUARD]: '1' };
    expect(shouldRelaunchForLegacyProvider({ execArgv: [], env })).toBe(false);
  });

  it('does not treat other guard values or other options as a skip', () => {
    const env = { [LEGACY_PROVIDER_GUARD]: '0', NODE_OPTIONS: '--no-warnings' };
    expect(shouldRelaunchForLegacyProvider({ execArgv: [], env })).toBe(true);
  });
});

describe('planLegacyProviderRelaunch', () => {
  const input = {
    execPath: '/usr/bin/node',
    execArgv: ['--no-warnings'],
    argv: ['/usr/bin/node', '/app/main.js'],
    env: {
      HOME: '/home/a',
      DEBUG: 'pw:channel',
      DEBUG_FILE: '/tmp/log',
      PATH: '/bin',
    },
  };

  it('runs the same entry with the flag first and keeps the execution arguments', () => {
    const plan = planLegacyProviderRelaunch(input);
    expect(plan.command).toBe('/usr/bin/node');
    expect(plan.args).toEqual([FLAG, '--no-warnings', '/app/main.js']);
  });

  it('sets the guard and drops DEBUG and DEBUG_FILE', () => {
    const { env } = planLegacyProviderRelaunch(input);
    expect(env).toEqual({
      HOME: '/home/a',
      PATH: '/bin',
      [LEGACY_PROVIDER_GUARD]: '1',
    });
  });

  it('never puts an environment value into the arguments', () => {
    const { args } = planLegacyProviderRelaunch(input);
    expect(args.join(' ')).not.toContain('pw:channel');
  });
});

describe('relaunchExitCode', () => {
  it('propagates the child exit code', () => {
    expect(relaunchExitCode({ code: 3, signal: null }, 'linux')).toBe(3);
  });

  it('maps death by SIGTERM to 143 on POSIX', () => {
    expect(relaunchExitCode({ code: null, signal: 'SIGTERM' }, 'darwin')).toBe(
      143,
    );
  });

  it('maps death by signal to 1 on Windows', () => {
    expect(relaunchExitCode({ code: null, signal: 'SIGTERM' }, 'win32')).toBe(
      1,
    );
  });

  it('maps death by SIGHUP to 129 and an unknown signal to 1', () => {
    expect(relaunchExitCode({ code: null, signal: 'SIGHUP' }, 'linux')).toBe(
      129,
    );
    expect(
      relaunchExitCode(
        { code: null, signal: 'SIGNOPE' as NodeJS.Signals },
        'linux',
      ),
    ).toBe(1);
  });

  it('treats a missing code and signal as failure', () => {
    expect(relaunchExitCode({ code: null, signal: null }, 'linux')).toBe(1);
  });
});
