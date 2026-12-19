import { describe, expect, it } from 'vitest';
import { walkIssuerChain } from '../../../../src/server-trust/application/walk-issuer-chain.ts';
import type { IssuerFetcher } from '../../../../src/server-trust/application/ports/issuer-fetcher.ts';
import type { InspectedCertificate } from '../../../../src/server-trust/application/ports/certificate-inspector.ts';
import {
  NOW,
  createFakeInspector,
  fakeBytes,
  fakeText,
  type FakeCertificate,
} from '../../../support/fake-certificates.ts';

const ROOT: FakeCertificate = { name: 'root', issuer: 'root' };
const inspector = createFakeInspector();

function inspected(certificate: FakeCertificate): InspectedCertificate {
  const result = inspector.inspect(fakeText(certificate));
  if (result === null) throw new Error('fake certificate did not parse');
  return result;
}

interface Served {
  readonly [url: string]: Uint8Array | null;
}

function fetcherOf(served: Served): IssuerFetcher & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    fetch(url) {
      calls.push(url);
      return Promise.resolve(served[url] ?? null);
    },
  };
}

interface WalkOptions {
  readonly trusted?: readonly FakeCertificate[];
  readonly signal?: AbortSignal;
}

function walk(
  chain: readonly FakeCertificate[],
  served: Served,
  { trusted = [ROOT], signal = new AbortController().signal }: WalkOptions = {},
) {
  const fetcher = fetcherOf(served);
  const result = walkIssuerChain(
    { fetcher, inspector, trusted: trusted.map(inspected), now: NOW },
    chain.map(inspected),
    signal,
  );
  return { result, fetcher };
}

const LEAF: FakeCertificate = {
  name: 'leaf',
  issuer: 'mid',
  isCa: false,
  aia: ['http://ca.test/mid.cer'],
};
const MID: FakeCertificate = { name: 'mid', issuer: 'root' };

describe('src/server-trust/application/walk-issuer-chain.ts', () => {
  it('fetches nothing when the last certificate is trusted by fingerprint', async () => {
    const { result, fetcher } = walk([LEAF, ROOT], {});
    await expect(result).resolves.toEqual([]);
    expect(fetcher.calls).toEqual([]);
  });

  it('fetches nothing when a trusted certificate issued the last one', async () => {
    const { result, fetcher } = walk([LEAF, MID], {});
    await expect(result).resolves.toEqual([]);
    expect(fetcher.calls).toEqual([]);
  });

  it('returns the fetched issuer after one hop', async () => {
    const { result, fetcher } = walk([LEAF], {
      'http://ca.test/mid.cer': fakeBytes(MID),
    });
    await expect(result).resolves.toEqual([fakeText(MID)]);
    expect(fetcher.calls).toEqual(['http://ca.test/mid.cer']);
  });

  it('returns both fetched issuers after two hops, nearest first', async () => {
    const leaf = { ...LEAF, issuer: 'b' };
    const b: FakeCertificate = {
      name: 'b',
      issuer: 'a',
      aia: ['http://ca.test/a.cer'],
    };
    const a: FakeCertificate = { name: 'a', issuer: 'root' };
    const { result } = walk([leaf], {
      'http://ca.test/mid.cer': fakeBytes(b),
      'http://ca.test/a.cer': fakeBytes(a),
    });
    await expect(result).resolves.toEqual([fakeText(b), fakeText(a)]);
  });

  it('gives up after three fetches when a fourth issuer is still missing', async () => {
    const chain = ['c1', 'c2', 'c3', 'c4'].map(
      (name, index): FakeCertificate => ({
        name,
        issuer: `c${String(index + 2)}`,
        aia: [`http://ca.test/${String(index + 1)}.cer`],
      }),
    );
    const { result, fetcher } = walk([{ ...LEAF, issuer: 'c1' }], {
      'http://ca.test/mid.cer': fakeBytes(chain[0]),
      'http://ca.test/1.cer': fakeBytes(chain[1]),
      'http://ca.test/2.cer': fakeBytes(chain[2]),
      'http://ca.test/3.cer': fakeBytes(chain[3]),
    });
    await expect(result).resolves.toEqual([]);
    expect(fetcher.calls).toHaveLength(3);
  });

  it('keeps nothing when the walk ends at an untrusted issuer', async () => {
    const other: FakeCertificate = { ...MID, issuer: 'unknown-root' };
    const { result } = walk([LEAF], {
      'http://ca.test/mid.cer': fakeBytes(other),
    });
    await expect(result).resolves.toEqual([]);
  });

  it('tries the second URL after a first response that is not a CA', async () => {
    const leaf = { ...LEAF, aia: ['http://ca.test/1', 'http://ca.test/2'] };
    const { result, fetcher } = walk([leaf], {
      'http://ca.test/1': fakeBytes({ ...MID, isCa: false }),
      'http://ca.test/2': fakeBytes(MID),
    });
    await expect(result).resolves.toEqual([fakeText(MID)]);
    expect(fetcher.calls).toEqual(['http://ca.test/1', 'http://ca.test/2']);
  });

  it('skips an expired issuer and one that is not valid yet', async () => {
    const leaf = {
      ...LEAF,
      aia: ['http://ca.test/old', 'http://ca.test/new', 'http://ca.test/ok'],
    };
    const { result } = walk([leaf], {
      'http://ca.test/old': fakeBytes({
        ...MID,
        validTo: '2020-01-01T00:00:00Z',
      }),
      'http://ca.test/new': fakeBytes({
        ...MID,
        validFrom: '2030-01-01T00:00:00Z',
      }),
      'http://ca.test/ok': fakeBytes(MID),
    });
    await expect(result).resolves.toEqual([fakeText(MID)]);
  });

  it('skips a response that does not issue the certificate, then tries the next', async () => {
    const leaf = { ...LEAF, aia: ['http://ca.test/1', 'http://ca.test/2'] };
    const { result } = walk([leaf], {
      'http://ca.test/1': fakeBytes({ name: 'stranger', issuer: 'root' }),
      'http://ca.test/2': fakeBytes(MID),
    });
    await expect(result).resolves.toEqual([fakeText(MID)]);
  });

  it('skips a body that is not a certificate', async () => {
    const leaf = { ...LEAF, aia: ['http://ca.test/1', 'http://ca.test/2'] };
    const { result } = walk([leaf], {
      'http://ca.test/1': new Uint8Array([1, 2, 3]),
      'http://ca.test/2': fakeBytes(MID),
    });
    await expect(result).resolves.toEqual([fakeText(MID)]);
  });

  it('keeps a CA that does not issue apart from an issuer that is not a CA', async () => {
    const notIssuing = walk([LEAF], {
      'http://ca.test/mid.cer': fakeBytes({ name: 'x', issuer: 'root' }),
    });
    await expect(notIssuing.result).resolves.toEqual([]);
    const notCa = walk([LEAF], {
      'http://ca.test/mid.cer': fakeBytes({ ...MID, isCa: false }),
    });
    await expect(notCa.result).resolves.toEqual([]);
  });

  it('ends with nothing when an AIA loop points back into the walk', async () => {
    const leaf = { ...LEAF, issuer: 'loop' };
    const loop: FakeCertificate = {
      name: 'loop',
      issuer: 'leaf',
      aia: ['http://ca.test/leaf.cer'],
    };
    const { result, fetcher } = walk([leaf], {
      'http://ca.test/mid.cer': fakeBytes(loop),
      'http://ca.test/leaf.cer': fakeBytes(leaf),
    });
    await expect(result).resolves.toEqual([]);
    expect(fetcher.calls).toEqual([
      'http://ca.test/mid.cer',
      'http://ca.test/leaf.cer',
    ]);
  });

  it('ends with nothing when a self-issued certificate is fetched again', async () => {
    const selfIssued: FakeCertificate = {
      name: 'self',
      issuer: 'self',
      aia: ['http://ca.test/self.cer'],
    };
    const { result } = walk([selfIssued], {
      'http://ca.test/self.cer': fakeBytes(selfIssued),
    });
    await expect(result).resolves.toEqual([]);
  });

  it('stops at the second fetch when two CAs point at each other', async () => {
    const a: FakeCertificate = {
      name: 'a',
      issuer: 'b',
      aia: ['http://ca.test/b.cer'],
    };
    const b: FakeCertificate = {
      name: 'b',
      issuer: 'a',
      aia: ['http://ca.test/a.cer'],
    };
    const { result, fetcher } = walk([a], {
      'http://ca.test/a.cer': fakeBytes(a),
      'http://ca.test/b.cer': fakeBytes(b),
    });
    await expect(result).resolves.toEqual([]);
    // Without loop detection the walk would only stop at the hop limit (3).
    expect(fetcher.calls).toEqual([
      'http://ca.test/b.cer',
      'http://ca.test/a.cer',
    ]);
  });

  it('stops at the first fetch when a probed CA is served again as its own issuer', async () => {
    const selfIssued: FakeCertificate = {
      name: 'self',
      issuer: 'self',
      aia: ['http://ca.test/self.cer'],
    };
    const { result, fetcher } = walk([selfIssued], {
      'http://ca.test/self.cer': fakeBytes(selfIssued),
    });
    await expect(result).resolves.toEqual([]);
    expect(fetcher.calls).toEqual(['http://ca.test/self.cer']);
  });

  it('never fetches a sixth URL', async () => {
    const urls = Array.from(
      { length: 7 },
      (_, index) => `http://ca.test/${String(index)}`,
    );
    const { result, fetcher } = walk([{ ...LEAF, aia: urls }], {});
    await expect(result).resolves.toEqual([]);
    expect(fetcher.calls).toEqual(urls.slice(0, 5));
  });

  it('fetches nothing once the signal is aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const { result, fetcher } = walk(
      [LEAF],
      { 'http://ca.test/mid.cer': fakeBytes(MID) },
      { signal: controller.signal },
    );
    await expect(result).resolves.toEqual([]);
    expect(fetcher.calls).toEqual([]);
  });
});
