import { EventEmitter } from 'node:events';
import tls from 'node:tls';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNodeChainProbe } from '../../../../src/server-trust/adapters/node-tls-chain-probe.ts';

const LEAF = new Uint8Array([1, 2, 3]);

/** A socket that reports one peer certificate and counts how it is used. */
class FakeSocket extends EventEmitter {
  reads = 0;
  destroys = 0;
  getPeerCertificate(): unknown {
    this.reads += 1;
    return { raw: LEAF, fingerprint256: 'AA' };
  }
  destroy(): void {
    this.destroys += 1;
  }
}

describe('src/server-trust/adapters/node-tls-chain-probe.ts (fake socket)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the chain it read on a secure connection when an error and a close follow', async () => {
    const socket = new FakeSocket();
    vi.spyOn(tls, 'connect').mockReturnValue(
      socket as unknown as tls.TLSSocket,
    );
    const pending = createNodeChainProbe().peerChain(
      'https://127.0.0.1:9',
      new AbortController().signal,
    );
    socket.emit('secureConnect');
    socket.emit('error', new Error('ECONNRESET'));
    socket.emit('close');
    await expect(pending).resolves.toEqual([LEAF]);
    expect(socket.reads).toBe(1);
    expect(socket.destroys).toBe(1);
  });

  it('reads the chain once when the error comes first and the handshake event after', async () => {
    const socket = new FakeSocket();
    vi.spyOn(tls, 'connect').mockReturnValue(
      socket as unknown as tls.TLSSocket,
    );
    const pending = createNodeChainProbe().peerChain(
      'https://127.0.0.1:9',
      new AbortController().signal,
    );
    socket.emit('error', new Error('certificate required'));
    socket.emit('secureConnect');
    await expect(pending).resolves.toEqual([LEAF]);
    expect(socket.reads).toBe(1);
  });
});
