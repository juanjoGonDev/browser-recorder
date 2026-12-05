import { describe, expect, it } from 'vitest';

import {
  callsWithoutMemoryKeyStore,
  countProductionCalls,
} from '../../support/production-keystore-scan.ts';

describe('tests/support/production-keystore-scan.ts', () => {
  it('flags a call without a key store and accepts the ones that inject it', () => {
    const source = `
      const a = { keyStore: createMemoryKeyStore() };
      createProductionServices({ paths, keyStore });
      createProductionServices(a);
      createProductionDeps(other);
    `;
    expect(callsWithoutMemoryKeyStore(source)).toStrictEqual([
      'createProductionDeps(',
    ]);
  });

  it('judges each inline call on its own arguments', () => {
    const source = `
      createProductionDeps({ paths, keyStore: memory });
      createProductionDeps({ paths, isHeadless: true });
    `;
    expect(callsWithoutMemoryKeyStore(source)).toStrictEqual([
      'createProductionDeps(',
    ]);
  });

  it('does not take a mention elsewhere in the file for an injection', () => {
    const source = `
      // keyStore: createMemoryKeyStore() is what a test should pass
      const note = 'keyStore: memory';
      const keyStoreFor = createKeyStoreFor(environment);
      createProductionReplayCommandServices({ paths, keyStore: keyStoreFor });
      createProductionServices(unrelated);
    `;
    expect(callsWithoutMemoryKeyStore(source)).toStrictEqual([
      'createProductionServices(',
    ]);
  });

  it('flags a variable whose initializer has no key store', () => {
    const source = `
      let options = { paths, isHeadless: true };
      createProductionServices(options);
    `;
    expect(callsWithoutMemoryKeyStore(source)).toStrictEqual([
      'createProductionServices(',
    ]);
  });

  it('accepts a typed variable assigned with a key store', () => {
    const source = `
      let options: Parameters<typeof createProductionServices>[0];
      options = { paths, keyStore: createMemoryKeyStore(), spawner };
      createProductionServices(options);
    `;
    expect(callsWithoutMemoryKeyStore(source)).toStrictEqual([]);
  });

  it('counts the calls it scans', () => {
    expect(
      countProductionCalls(
        'createProductionDeps({}); // createProductionServices(x)\ncreateProductionServices({});',
      ),
    ).toBe(2);
  });
});
