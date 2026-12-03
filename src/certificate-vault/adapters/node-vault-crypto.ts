import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import type { VaultCrypto } from '../application/ports/vault-crypto.ts';
import type { Sealed } from '../domain/vault-envelope.ts';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const KEY_ID_LABEL = 'browser-recorder/certificate-vault/key-id';
const KEY_ID_HEX_CHARS = 16;

function seal(key: Uint8Array, plaintext: string, aad: string): Sealed {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(aad));
  const data = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

function open(key: Uint8Array, sealed: Sealed, aad: string): string | null {
  try {
    const decipher = createDecipheriv(
      ALGORITHM,
      key,
      Buffer.from(sealed.iv, 'base64'),
    );
    decipher.setAAD(Buffer.from(aad));
    decipher.setAuthTag(Buffer.from(sealed.tag, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(sealed.data, 'base64')),
      decipher.final(),
    ]);
    return plain.toString('utf8');
  } catch {
    return null;
  }
}

export function createNodeVaultCrypto(): VaultCrypto {
  return {
    newKey: () => new Uint8Array(randomBytes(KEY_BYTES)),
    newId: () => randomUUID(),
    keyIdOf: (key) =>
      createHmac('sha256', key)
        .update(KEY_ID_LABEL)
        .digest('hex')
        .slice(0, KEY_ID_HEX_CHARS),
    seal,
    open,
  };
}
