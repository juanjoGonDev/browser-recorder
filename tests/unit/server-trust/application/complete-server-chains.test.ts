import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  completeServerChains,
  type ChainCompletionDeps,
} from '../../../../src/server-trust/application/complete-server-chains.ts';
import {
  COMPLETION_DEADLINE_MS,
  MAX_EXTRA_CA_PEM_CHARS,
} from '../../../../src/server-trust/domain/trust-limits.ts';
import {
  NOW,
  createFakeInspector,
  fakeBytes,
  fakeText,
  type FakeCertificate,
} from '../../../support/fake-certificates.ts';

const ROOT: FakeCertificate = { name: 'root', issuer: 'root' };
const MID: FakeCertificate = { name: 'mid', issuer: 'root' };

function leafOf(
  name: string,
  issuer: FakeCertificate,
  url: string,
): FakeCertificate {
  return { name, issuer: issuer.name, isCa: false, aia: [url] };
}

const A_LEAF = leafOf('a-leaf', MID, 'http://ca.test/mid.cer');

type ProbeFn = (origin: string, signal: AbortSignal) => Promise<Uint8Array[]>;

interface Rig {
  readonly deps: ChainCompletionDeps;
  readonly probed: string[];
  readonly fetched: string[];
  readonly defaults: ReturnType<typeof vi.fn>;
  readonly system: ReturnType<typeof vi.fn>;
}

function rig(
  probe: ProbeFn,
  served: Partial<Record<string, FakeCertificate>> = {
    'http://ca.test/mid.cer': MID,
  },
  lists: {
    defaults?: () => readonly string[];
    system?: () => readonly string[];
  } = {},
): Rig {
  const probed: string[] = [];
  const fetched: string[] = [];
  const defaults = vi.fn(lists.defaults ?? (() => [fakeText(ROOT)]));
  const system = vi.fn(lists.system ?? (() => []));
  return {
    probed,
    fetched,
    defaults,
    system,
    deps: {
      probe: {
        peerChain(origin, signal) {
          probed.push(origin);
          return probe(origin, signal);
        },
      },
      fetcher: {
        fetch(url) {
          fetched.push(url);
          const certificate = served[url];
          return Promise.resolve(
            certificate === undefined ? null : fakeBytes(certificate),
          );
        },
      },
      inspector: createFakeInspector(),
      store: { defaults, system },
      now: () => NOW,
    },
  };
}

const chainOf = (...certificates: FakeCertificate[]): Uint8Array[] =>
  certificates.map(fakeBytes);

describe('src/server-trust/application/complete-server-chains.ts', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('probes and reads nothing without origins', async () => {
    const { deps, probed, defaults, system } = rig(() => Promise.resolve([]));
    await expect(completeServerChains(deps, [])).resolves.toEqual([]);
    expect(probed).toEqual([]);
    expect(defaults).not.toHaveBeenCalled();
    expect(system).not.toHaveBeenCalled();
  });

  it('returns the intermediate that completes an origin chain', async () => {
    const { deps, fetched } = rig(() => Promise.resolve(chainOf(A_LEAF)));
    await expect(
      completeServerChains(deps, ['https://a.test']),
    ).resolves.toEqual([fakeText(MID)]);
    expect(fetched).toEqual(['http://ca.test/mid.cer']);
  });

  it('returns nothing for an origin whose probe read no chain', async () => {
    const { deps, fetched } = rig(() => Promise.resolve([]));
    await expect(
      completeServerChains(deps, ['https://a.test']),
    ).resolves.toEqual([]);
    expect(fetched).toEqual([]);
  });

  it('probes and fetches again on every completion, caching nothing across launches', async () => {
    const { deps, probed, fetched } = rig(() =>
      Promise.resolve(chainOf(A_LEAF)),
    );
    const first = await completeServerChains(deps, ['https://a.test']);
    const second = await completeServerChains(deps, ['https://a.test']);
    expect(second).toEqual(first);
    expect(first).toEqual([fakeText(MID)]);
    expect(probed).toEqual(['https://a.test', 'https://a.test']);
    expect(fetched).toEqual([
      'http://ca.test/mid.cer',
      'http://ca.test/mid.cer',
    ]);
  });

  it('gives an origin nothing when only part of its probed chain parses', async () => {
    const { deps, fetched } = rig(() =>
      Promise.resolve([...chainOf(A_LEAF), new Uint8Array([1, 2, 3])]),
    );
    await expect(
      completeServerChains(deps, ['https://a.test']),
    ).resolves.toEqual([]);
    expect(fetched).toEqual([]);
  });

  it('keeps nothing for a self-signed untrusted leaf without an issuer URL', async () => {
    const selfSigned: FakeCertificate = {
      name: 'self-signed',
      issuer: 'self-signed',
      isCa: false,
    };
    const { deps, fetched } = rig(() => Promise.resolve(chainOf(selfSigned)));
    await expect(
      completeServerChains(deps, ['https://a.test']),
    ).resolves.toEqual([]);
    expect(fetched).toEqual([]);
  });

  it('trusts a root that only the system store holds', async () => {
    const sysRoot: FakeCertificate = { name: 'sys-root', issuer: 'sys-root' };
    const leaf = leafOf(
      'l',
      { name: 'sys-root', issuer: 'x' },
      'http://ca.test/none',
    );
    const { deps, fetched } = rig(
      () => Promise.resolve(chainOf(leaf)),
      {},
      {
        system: () => [fakeText(sysRoot)],
      },
    );
    await expect(
      completeServerChains(deps, ['https://a.test']),
    ).resolves.toEqual([]);
    expect(fetched).toEqual([]);
  });

  it('starts every probe before any of them finishes', async () => {
    const releases: (() => void)[] = [];
    const { deps, probed } = rig(
      () =>
        new Promise((resolve) => {
          releases.push(() => {
            resolve([]);
          });
        }),
    );
    const done = completeServerChains(deps, [
      'https://a.test',
      'https://b.test',
      'https://c.test',
    ]);
    await vi.waitFor(() => {
      expect(probed).toEqual([
        'https://a.test',
        'https://b.test',
        'https://c.test',
      ]);
    });
    for (const release of releases) release();
    await expect(done).resolves.toEqual([]);
  });

  it('returns a certificate needed by two origins once', async () => {
    const { deps } = rig((origin) =>
      Promise.resolve(chainOf(leafOf(origin, MID, 'http://ca.test/mid.cer'))),
    );
    await expect(
      completeServerChains(deps, ['https://a.test', 'https://b.test']),
    ).resolves.toEqual([fakeText(MID)]);
  });

  it('keeps the finished origin and aborts the slow one at the deadline', async () => {
    vi.useFakeTimers();
    let slowSignal: AbortSignal | undefined;
    const { deps } = rig((origin, signal) => {
      if (origin === 'https://fast.test') {
        return Promise.resolve(chainOf(A_LEAF));
      }
      slowSignal = signal;
      return new Promise(() => undefined);
    });
    let result: readonly string[] | undefined;
    void completeServerChains(deps, [
      'https://slow.test',
      'https://fast.test',
    ]).then((value) => {
      result = value;
    });
    await vi.advanceTimersByTimeAsync(COMPLETION_DEADLINE_MS - 1);
    expect(result).toBeUndefined();
    expect(slowSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(slowSignal?.aborted).toBe(true);
    expect(result).toEqual([fakeText(MID)]);
  });

  it('survives a probe that throws and a fetcher that rejects', async () => {
    const { deps } = rig((origin) => {
      if (origin === 'https://bad.test') throw new Error('boom');
      return Promise.resolve(chainOf(A_LEAF));
    });
    await expect(
      completeServerChains(deps, ['https://bad.test', 'https://ok.test']),
    ).resolves.toEqual([fakeText(MID)]);
    const rejecting = {
      ...deps,
      fetcher: { fetch: () => Promise.reject(new Error('net')) },
    };
    await expect(
      completeServerChains(rejecting, ['https://ok.test']),
    ).resolves.toEqual([]);
  });

  it('gives nothing when the default list cannot be read', async () => {
    const { deps, probed } = rig(
      () => Promise.resolve(chainOf(A_LEAF)),
      undefined,
      {
        defaults: () => {
          throw new Error('no store');
        },
      },
    );
    await expect(
      completeServerChains(deps, ['https://a.test']),
    ).resolves.toEqual([]);
    expect(probed).toEqual([]);
  });

  it('counts an unreadable system list as empty', async () => {
    const { deps } = rig(() => Promise.resolve(chainOf(A_LEAF)), undefined, {
      system: () => {
        throw new Error('no system store');
      },
    });
    await expect(
      completeServerChains(deps, ['https://a.test']),
    ).resolves.toEqual([fakeText(MID)]);
  });

  it('drops the chain that would pass the PEM budget', async () => {
    const big = (name: string): FakeCertificate => ({
      name: name.repeat(MAX_EXTRA_CA_PEM_CHARS / 2),
      issuer: 'root',
    });
    const first = big('1');
    const second = big('2');
    const { deps } = rig(
      (origin) =>
        Promise.resolve(
          chainOf(
            leafOf(
              origin,
              origin === 'https://a.test' ? first : second,
              `http://ca.test/${origin === 'https://a.test' ? 'a' : 'b'}.cer`,
            ),
          ),
        ),
      { 'http://ca.test/a.cer': first, 'http://ca.test/b.cer': second },
    );
    await expect(
      completeServerChains(deps, ['https://a.test', 'https://b.test']),
    ).resolves.toEqual([fakeText(first)]);
  });
});
