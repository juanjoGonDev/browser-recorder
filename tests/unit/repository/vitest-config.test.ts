import config from '../../../vitest.config.ts';
import { describe, expect, it } from 'vitest';

describe('vitest.config.ts', () => {
  it('caps concurrency on slower CI platforms and defaults to two elsewhere', () => {
    const isNonLinuxCi =
      process.env.CI === 'true' && process.platform !== 'linux';
    const expectedMaxWorkers = isNonLinuxCi ? 1 : 2;
    expect(config.test?.maxWorkers).toBe(expectedMaxWorkers);
  });
});
