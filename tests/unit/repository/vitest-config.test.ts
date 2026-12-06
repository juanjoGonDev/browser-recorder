import config from '../../../vitest.config.ts';
import { describe, expect, it } from 'vitest';

describe('vitest.config.ts', () => {
  it('caps the default worker count at four', () => {
    expect(config.test?.maxWorkers).toBe(4);
  });
});
