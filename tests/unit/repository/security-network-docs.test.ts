import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');

function readDoc(name: string): string {
  return readFileSync(path.join(ROOT, name), 'utf8');
}

describe('SECURITY.md network behavior', () => {
  const security = readDoc('SECURITY.md');
  const flat = security.replace(/\s+/gu, ' ');

  it('no longer claims the app listens on no port and sends nothing', () => {
    expect(flat).not.toMatch(/listens on no port/u);
    expect(flat).not.toMatch(/sends nothing anywhere/u);
  });

  it('keeps the telemetry promise that is still true', () => {
    expect(flat).toMatch(/no telemetry/iu);
  });

  it('names the loopback SOCKS proxy and who can reach it', () => {
    expect(flat).toMatch(/SOCKS5? proxy on `?127\.0\.0\.1/u);
    expect(flat).toMatch(/no authentication|unauthenticated/iu);
    expect(flat).toMatch(/any local (process|user|account)/iu);
    expect(flat).toMatch(/shared or multi-user machines/u);
  });

  it('says a certificate launch connects to the listed sites and fetches issuer URLs', () => {
    expect(flat).toMatch(/connects to every origin/u);
    expect(flat).toMatch(/AIA issuer URLs/u);
  });

  it('documents that proxy variables are ignored by the probe and fetcher', () => {
    expect(flat).toMatch(/HTTPS_PROXY/u);
    expect(flat).toMatch(/NO_PROXY/u);
  });
});

describe('README.md certificate network notes', () => {
  const readme = readDoc('README.md').replace(/\s+(?:> )?/gu, ' ');

  it('warns against certificates on shared machines', () => {
    expect(readme).toMatch(/shared or multi-user machines/u);
    expect(readme).toMatch(/127\.0\.0\.1/u);
  });

  it('documents that HTTPS_PROXY is not honored', () => {
    expect(readme).toMatch(/HTTPS_PROXY/u);
  });
});
