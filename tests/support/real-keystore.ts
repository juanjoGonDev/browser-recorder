type Environment = Readonly<Record<string, string | undefined>>;

const REAL_KEYSTORE_VARIABLE = 'BROWSER_RECORDER_REAL_KEYSTORE_TESTS';
const ENABLED = '1';

/**
 * The real OS keystore tests touch the developer's own keychain, so they are
 * opt-in and never run in CI.
 */
export function isRealKeystoreEnabled(environment: Environment): boolean {
  return environment[REAL_KEYSTORE_VARIABLE] === ENABLED;
}
