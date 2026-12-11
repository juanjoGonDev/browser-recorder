import { describe, expect, it } from 'vitest';
import { normalizeTypedPath } from '../../../src/certificate-vault/domain/typed-path.ts';

describe('src/certificate-vault/domain/typed-path.ts', () => {
  it('removes surrounding single and double quotes', () => {
    expect(
      normalizeTypedPath("'/Users/me/My Certs/id.p12'", '/h', 'darwin'),
    ).toBe('/Users/me/My Certs/id.p12');
    expect(
      normalizeTypedPath('"C:\\certs\\id.pfx"', 'C:\\Users\\me', 'win32'),
    ).toBe('C:\\certs\\id.pfx');
  });

  it('unescapes backslash escapes on POSIX only', () => {
    expect(
      normalizeTypedPath('/Users/me/My\\ Certs/id.p12', '/h', 'linux'),
    ).toBe('/Users/me/My Certs/id.p12');
    expect(normalizeTypedPath('C:\\My\\ Certs\\id.pfx', 'C:\\h', 'win32')).toBe(
      'C:\\My\\ Certs\\id.pfx',
    );
  });

  it('keeps backslashes literal inside quotes', () => {
    expect(normalizeTypedPath("'/a/b\\ c'", '/h', 'linux')).toBe('/a/b\\ c');
  });

  it('expands a leading tilde with the injected home', () => {
    expect(normalizeTypedPath('~/certs/id.p12', '/home/me', 'linux')).toBe(
      '/home/me/certs/id.p12',
    );
    expect(normalizeTypedPath('~', '/home/me/', 'linux')).toBe('/home/me');
    expect(
      normalizeTypedPath('~\\certs\\id.pfx', 'C:\\Users\\me', 'win32'),
    ).toBe('C:\\Users\\me\\certs\\id.pfx');
  });

  it('leaves a tilde in the middle or a user form alone', () => {
    expect(normalizeTypedPath('/a/~/b', '/home/me', 'linux')).toBe('/a/~/b');
    expect(normalizeTypedPath('~other/x', '/home/me', 'linux')).toBe(
      '~other/x',
    );
  });

  it('trims and leaves a plain path unchanged', () => {
    expect(normalizeTypedPath('  /tmp/id.p12  ', '/h', 'linux')).toBe(
      '/tmp/id.p12',
    );
    expect(normalizeTypedPath('/tmp/id.p12', '/h', 'linux')).toBe(
      '/tmp/id.p12',
    );
    expect(normalizeTypedPath('', '/h', 'linux')).toBe('');
  });
});
