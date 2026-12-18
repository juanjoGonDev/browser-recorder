import { describe, expect, it, vi } from 'vitest';

import type {
  ProcessSpawner,
  SpawnedProcess,
  SpawnRequest,
} from '../../../src/replay/application/ports/process-spawner.ts';
import { withScriptCheck } from '../../../src/replay/adapters/script-checking-spawner.ts';

const REQUEST: SpawnRequest = {
  command: 'node',
  args: ['/r/recordings/a/script.mjs'],
  cwd: '/r',
  env: {},
};

describe('withScriptCheck', () => {
  it('throws a message naming the file and spawns nothing when it is missing', () => {
    const spawnMock = vi.fn();
    const inner: ProcessSpawner = { spawn: spawnMock };
    const spawner = withScriptCheck(inner, () => false);

    expect(() => spawner.spawn(REQUEST)).toThrow(
      'Replay script not found: /r/recordings/a/script.mjs',
    );
    expect(spawnMock).not.toHaveBeenCalled();
  });

  it('delegates when the script exists', () => {
    const child = {} as SpawnedProcess;
    const inner: ProcessSpawner = { spawn: vi.fn(() => child) };
    const exists = vi.fn(() => true);

    const result = withScriptCheck(inner, exists).spawn(REQUEST);

    expect(result).toBe(child);
    expect(exists).toHaveBeenCalledWith('/r/recordings/a/script.mjs');
  });

  it('delegates untouched when there is no script argument', () => {
    const spawnMock = vi.fn();
    const inner: ProcessSpawner = { spawn: spawnMock };

    withScriptCheck(inner, () => false).spawn({ ...REQUEST, args: [] });

    expect(spawnMock).toHaveBeenCalledOnce();
  });
});

describe('withScriptCheck with a leading Node flag', () => {
  it('checks the last argument, not the flag', () => {
    const exists = vi.fn(() => true);
    const inner: ProcessSpawner = {
      spawn: vi.fn(() => ({}) as SpawnedProcess),
    };

    withScriptCheck(inner, exists).spawn({
      ...REQUEST,
      args: ['--openssl-legacy-provider', '/r/recordings/a/script.mjs'],
    });

    expect(exists).toHaveBeenCalledWith('/r/recordings/a/script.mjs');
    expect(exists).not.toHaveBeenCalledWith('--openssl-legacy-provider');
  });

  it('refuses a missing script behind a flag and names the file', () => {
    const spawnMock = vi.fn();
    const inner: ProcessSpawner = { spawn: spawnMock };

    expect(() =>
      withScriptCheck(inner, () => false).spawn({
        ...REQUEST,
        args: ['--openssl-legacy-provider', '/r/gone.mjs'],
      }),
    ).toThrow('Replay script not found: /r/gone.mjs');
    expect(spawnMock).not.toHaveBeenCalled();
  });
});
