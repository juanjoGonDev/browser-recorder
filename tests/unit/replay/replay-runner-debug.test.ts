import { describe, expect, it } from 'vitest';

import type {
  ProcessSpawner,
  SpawnedProcess,
  SpawnRequest,
} from '../../../src/replay/application/ports/process-spawner.ts';
import { startReplay } from '../../../src/replay/application/replay-runner.ts';

// Patchright logs every call of its API, typed keys included, on stderr when
// DEBUG asks for it, so no replay may inherit that variable.
function spawnEnvironment(
  parentEnv: Readonly<Record<string, string | undefined>>,
  launchEnv: Readonly<Record<string, string>> = {},
): Readonly<Record<string, string>> {
  const requests: SpawnRequest[] = [];
  const child: SpawnedProcess = {
    onStdout: () => undefined,
    onStderr: () => undefined,
    onExit: () => undefined,
    writeStdin: () => undefined,
    kill: () => undefined,
  };
  const spawner: ProcessSpawner = {
    spawn: (request) => {
      requests.push(request);
      return child;
    },
  };
  startReplay(
    { spawner, nodePath: '/usr/bin/node', cancelGraceMs: 1, parentEnv },
    {
      scriptPath: '/r/script.mjs',
      cwd: '/r',
      isHeadless: false,
      launchEnv,
      stepOffsetsMs: [],
    },
  );
  return requests[0]?.env ?? {};
}

describe('startReplay and the debug variables', () => {
  it('blanks DEBUG and DEBUG_FILE for a replay without a certificate too', () => {
    expect(spawnEnvironment({})).toMatchObject({ DEBUG: '', DEBUG_FILE: '' });
  });

  it.each(['debug', 'Debug_File', 'DEBUG'])(
    'blanks the variable %s the way the parent spelled it',
    (name) => {
      const env = spawnEnvironment({ [name]: 'pw:api' });

      expect(env[name]).toBe('');
    },
  );

  it('blanks a debug variable that the launch environment names in other letters', () => {
    expect(spawnEnvironment({}, { debug: 'pw:api' })['debug']).toBe('');
  });

  it('leaves the other variables of the parent alone', () => {
    const env = spawnEnvironment({ DEBUGGER: 'x', PATH: '/bin' });

    expect(env).not.toHaveProperty('DEBUGGER');
    expect(env).not.toHaveProperty('PATH');
  });
});
