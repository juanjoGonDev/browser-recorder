import { describe, expect, it } from 'vitest';
import { isRealKeystoreEnabled } from '../../support/real-keystore.ts';

describe('tests/support/real-keystore.ts', () => {
  it('is on only for the exact value 1', () => {
    expect(
      isRealKeystoreEnabled({ BROWSER_RECORDER_REAL_KEYSTORE_TESTS: '1' }),
    ).toBe(true);
    expect(
      isRealKeystoreEnabled({ BROWSER_RECORDER_REAL_KEYSTORE_TESTS: 'true' }),
    ).toBe(false);
    expect(isRealKeystoreEnabled({})).toBe(false);
  });

  it('is off in the test environment unless the developer opted in', () => {
    const isOptedIn =
      process.env['BROWSER_RECORDER_REAL_KEYSTORE_TESTS'] === '1';

    expect(isRealKeystoreEnabled(process.env)).toBe(isOptedIn);
  });
});
