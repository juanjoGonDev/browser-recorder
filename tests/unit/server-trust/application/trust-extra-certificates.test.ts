import { describe, expect, it, vi } from 'vitest';
import { trustExtraCertificates } from '../../../../src/server-trust/application/trust-extra-certificates.ts';
import type { TrustStore } from '../../../../src/server-trust/application/ports/trust-store.ts';

function store(
  overrides: Partial<TrustStore> = {},
  initial: readonly string[] = ['D1', 'D2'],
): TrustStore & {
  current: readonly string[];
  replace: ReturnType<typeof vi.fn>;
} {
  const state = { current: initial };
  const replace = vi.fn((pems: readonly string[]) => {
    state.current = pems;
  });
  return {
    defaults: () => state.current,
    system: () => ['S1', 'D2'],
    replaceDefaults: replace,
    replace,
    get current() {
      return state.current;
    },
    ...overrides,
  };
}

describe('src/server-trust/application/trust-extra-certificates.ts', () => {
  it('sets the default, system and extra certificates without repeats', () => {
    const fake = store();
    trustExtraCertificates(fake, ['E1', 'S1']);
    expect(fake.current).toEqual(['D1', 'D2', 'S1', 'E1']);
  });

  it('still adds the system store when there are no extra certificates', () => {
    const fake = store();
    trustExtraCertificates(fake, []);
    expect(fake.current).toEqual(['D1', 'D2', 'S1']);
  });

  it('restores the original list exactly once', () => {
    const fake = store();
    const restore = trustExtraCertificates(fake, ['E1']);
    restore();
    expect(fake.current).toEqual(['D1', 'D2']);
    restore();
    expect(fake.replace).toHaveBeenCalledTimes(2);
  });

  it('leaves the list alone and returns a no-op when the defaults cannot be read', () => {
    const fake = store({
      defaults: () => {
        throw new Error('no store');
      },
    });
    const restore = trustExtraCertificates(fake, ['E1']);
    restore();
    expect(fake.replace).not.toHaveBeenCalled();
  });

  it('counts an unreadable system list as empty', () => {
    const fake = store({
      system: () => {
        throw new Error('no system store');
      },
    });
    trustExtraCertificates(fake, ['E1']);
    expect(fake.current).toEqual(['D1', 'D2', 'E1']);
  });

  it('returns a no-op restore when replacing the list throws', () => {
    const replace = vi.fn(() => {
      throw new Error('bad pem');
    });
    const fake = store({ replaceDefaults: replace });
    const restore = trustExtraCertificates(fake, ['E1']);
    restore();
    expect(replace).toHaveBeenCalledTimes(1);
  });
});
