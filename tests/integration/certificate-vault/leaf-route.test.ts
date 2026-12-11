import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Socket } from 'node:net';
import { resolve } from 'node:path';
import { createSecureContext, TLSSocket } from 'node:tls';
import { describe, expect, it } from 'vitest';

const fixture = (name: string): Buffer =>
  readFileSync(
    resolve(import.meta.dirname, '../../fixtures/certificates', name),
  );

const leafOf = (file: string, passphrase: string): X509Certificate => {
  const secureContext = createSecureContext({ pfx: fixture(file), passphrase });
  const socket = new TLSSocket(new Socket(), { isServer: true, secureContext });
  const raw = socket.getCertificate();
  socket.destroy();
  if (raw === null || !('raw' in raw)) throw new Error('no leaf certificate');
  return new X509Certificate(raw.raw);
};

// Pins the documented route chosen by the Phase 0 spike: the leaf is readable
// from a server-side TLSSocket over the secure context, with no handshake.
describe('leaf certificate route', () => {
  it('reads the modern client leaf, not the CA, without a handshake', () => {
    const leaf = leafOf('client-modern.p12', 'test-modern');

    expect(leaf.subject).toBe('CN=BROWSER RECORDER TEST - 00000000T');
    expect(leaf.validToDate.getUTCFullYear()).toBe(2126);
  });

  it('reads the server leaf from a different fixture', () => {
    expect(leafOf('server.p12', 'test-server').subject).toBe('CN=localhost');
  });
});
