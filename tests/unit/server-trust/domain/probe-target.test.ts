import { describe, expect, it } from 'vitest';
import { probeTarget } from '../../../../src/server-trust/domain/probe-target.ts';

describe('src/server-trust/domain/probe-target.ts', () => {
  it('uses port 443 and the host as servername for a DNS name', () => {
    expect(probeTarget('https://a.test')).toEqual({
      host: 'a.test',
      port: 443,
      servername: 'a.test',
    });
  });

  it('keeps an explicit port', () => {
    expect(probeTarget('https://a.test:8443')).toEqual({
      host: 'a.test',
      port: 8443,
      servername: 'a.test',
    });
  });

  it('sets no servername for an IPv4 host', () => {
    expect(probeTarget('https://127.0.0.1:9')).toEqual({
      host: '127.0.0.1',
      port: 9,
      servername: null,
    });
  });

  it('unbrackets an IPv6 host and sets no servername', () => {
    expect(probeTarget('https://[::1]:9')).toEqual({
      host: '::1',
      port: 9,
      servername: null,
    });
  });

  it.each(['http://a.test', 'garbage', ''])('gives null for %s', (origin) => {
    expect(probeTarget(origin)).toBeNull();
  });
});
