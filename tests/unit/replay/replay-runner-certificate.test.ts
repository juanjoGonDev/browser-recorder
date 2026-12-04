import { describe, expect, it } from 'vitest';

import type {
  ProcessSpawner,
  SpawnedProcess,
  SpawnRequest,
} from '../../../src/replay/application/ports/process-spawner.ts';
import { startReplay } from '../../../src/replay/application/replay-runner.ts';
import type { ClientCertificateHandoff } from '../../../src/shared/domain/client-certificate.ts';
import { OPENSSL_LEGACY_PROVIDER_FLAG } from '../../../src/shared/domain/client-certificate.ts';

const SECRET = 'hunter2-passphrase';
const PFX = 'cGZ4LWJ5dGVz';
const CERTIFICATE: ClientCertificateHandoff = {
  label: 'FNMT',
  pfxBase64: PFX,
  passphrase: SECRET,
  origins: ['https://a.test'],
  extraCaCertificates: [],
};

interface Setup {
  readonly requests: SpawnRequest[];
  readonly writes: string[];
  readonly cancel: () => Promise<void>;
}

function begin(certificate?: ClientCertificateHandoff): Setup {
  const requests: SpawnRequest[] = [];
  const writes: string[] = [];
  const child: SpawnedProcess = {
    onStdout: () => undefined,
    onStderr: () => undefined,
    onExit: () => undefined,
    writeStdin: (text) => writes.push(text),
    kill: () => undefined,
  };
  const spawner: ProcessSpawner = {
    spawn: (request) => {
      requests.push(request);
      return child;
    },
  };
  const run = startReplay(
    { spawner, nodePath: '/usr/bin/node', cancelGraceMs: 1 },
    {
      scriptPath: '/r/script.mjs',
      cwd: '/r',
      isHeadless: false,
      launchEnv: {},
      stepOffsetsMs: [],
      ...(certificate === undefined ? {} : { certificate }),
    },
  );
  return { requests, writes, cancel: () => run.cancel() };
}

describe('startReplay with a client certificate', () => {
  it('spawns with the legacy flag first and blanks the debug variables', () => {
    const { requests } = begin(CERTIFICATE);
    expect(requests[0]?.args).toStrictEqual([
      OPENSSL_LEGACY_PROVIDER_FLAG,
      '/r/script.mjs',
    ]);
    expect(requests[0]?.env).toMatchObject({ DEBUG: '', DEBUG_FILE: '' });
  });

  it('never overrides NODE_OPTIONS', () => {
    const { requests } = begin(CERTIFICATE);
    expect(requests[0]?.env).not.toHaveProperty('NODE_OPTIONS');
  });

  it('writes the hand-off line as the first stdin write, before any abort', async () => {
    const { writes, cancel } = begin(CERTIFICATE);
    expect(writes).toHaveLength(1);
    expect(JSON.parse(writes[0] ?? '')).toMatchObject({
      version: 1,
      certificate: { label: 'FNMT', pfx: PFX, passphrase: SECRET },
    });
    void cancel();
    await Promise.resolve();
    expect(writes[1]).toBe('abort\n');
  });

  it('keeps the secret out of argv and env', () => {
    const { requests } = begin(CERTIFICATE);
    const visible = JSON.stringify([requests[0]?.args, requests[0]?.env]);
    expect(visible).not.toContain(SECRET);
    expect(visible).not.toContain(PFX);
  });

  it('leaves an unassigned spawn without flag, debug blanks or stdin writes', () => {
    const { requests, writes } = begin();
    expect(requests[0]?.args).toStrictEqual(['/r/script.mjs']);
    expect(requests[0]?.env).not.toHaveProperty('DEBUG');
    expect(requests[0]?.env).not.toHaveProperty('DEBUG_FILE');
    expect(writes).toStrictEqual([]);
  });
});
