import {
  parseContents,
  serializeContents,
  type VaultContents,
} from '../domain/vault-contents.ts';
import {
  aadFor,
  assertKeyId,
  parseEnvelope,
  serializeEnvelope,
} from '../domain/vault-envelope.ts';
import { VaultFailure } from '../domain/vault-errors.ts';
import type { MasterKeyStore } from './ports/master-key-store.ts';
import type { VaultCrypto } from './ports/vault-crypto.ts';
import type { VaultFile } from './ports/vault-file.ts';

export interface VaultStoreDeps {
  readonly file: VaultFile;
  readonly keys: MasterKeyStore;
  readonly crypto: VaultCrypto;
}

export interface Mutation<T> {
  readonly next: VaultContents;
  readonly result: T;
}

export interface VaultStore {
  /** Decrypts the vault; with no vault file it answers empty without the keystore. */
  load(): Promise<VaultContents>;
  /**
   * Reads, mutates and writes as one step on the single in-process write
   * chain. A throwing `mutate` writes nothing. Emptying the vault deletes the
   * file.
   */
  update<T>(mutate: (contents: VaultContents) => Mutation<T>): Promise<T>;
}

interface Snapshot {
  readonly contents: VaultContents;
  readonly isStored: boolean;
}

const noop = (): void => undefined;

interface KeyHolder {
  forRead(): Promise<Uint8Array>;
  forWrite(isStored: boolean): Promise<Uint8Array>;
}

/** Caches the master key for the process; creates it only on a first write. */
function createKeyHolder(deps: VaultStoreDeps): KeyHolder {
  let cached: Uint8Array | null = null;
  return {
    async forRead() {
      if (cached !== null) return cached;
      const key = await deps.keys.load();
      if (key === null) throw new VaultFailure({ kind: 'key-missing' });
      cached = key;
      return key;
    },
    // The cache is trusted only while a vault file stands behind it: a reset
    // removes the file (and on Windows the key blob), so a vault written after
    // one must go back to the keystore instead of reusing a key nobody holds.
    async forWrite(isStored) {
      if (isStored && cached !== null) return cached;
      const existing = await deps.keys.load();
      const key = existing ?? deps.crypto.newKey();
      if (existing === null) await deps.keys.save(key);
      cached = key;
      return key;
    },
  };
}

interface StoreContext extends VaultStoreDeps {
  readonly holder: KeyHolder;
}

async function readSnapshot(ctx: StoreContext): Promise<Snapshot> {
  const text = await ctx.file.read();
  if (text === null) return { contents: { entries: [] }, isStored: false };
  const envelope = parseEnvelope(text);
  const key = await ctx.holder.forRead();
  assertKeyId(envelope, ctx.crypto.keyIdOf(key));
  const plain = ctx.crypto.open(key, envelope, aadFor(envelope.keyId));
  if (plain === null) throw new VaultFailure({ kind: 'vault-unreadable' });
  return { contents: parseContents(plain), isStored: true };
}

async function writeSnapshot(
  ctx: StoreContext,
  next: VaultContents,
  isStored: boolean,
): Promise<void> {
  if (next.entries.length === 0) {
    if (isStored) await ctx.file.remove();
    return;
  }
  const key = await ctx.holder.forWrite(isStored);
  const keyId = ctx.crypto.keyIdOf(key);
  const sealed = ctx.crypto.seal(key, serializeContents(next), aadFor(keyId));
  await ctx.file.write(serializeEnvelope(keyId, sealed));
}

export function createVaultStore(deps: VaultStoreDeps): VaultStore {
  const ctx: StoreContext = { ...deps, holder: createKeyHolder(deps) };
  let chain: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const run = chain.then(task);
    chain = run.then(noop, noop);
    return run;
  };
  return {
    load: () => enqueue(async () => (await readSnapshot(ctx)).contents),
    update: (mutate) =>
      enqueue(async () => {
        const snapshot = await readSnapshot(ctx);
        const { next, result } = mutate(snapshot.contents);
        await writeSnapshot(ctx, next, snapshot.isStored);
        return result;
      }),
  };
}
