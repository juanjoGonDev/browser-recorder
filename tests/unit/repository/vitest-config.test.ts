import process from 'node:process';

import { describe, expect, it } from 'vitest';

import config, { maxWorkersFor } from '../../../vitest.config.ts';

describe('vitest.config.ts', () => {
  it('uses one worker on Windows and macOS CI', () => {
    expect(maxWorkersFor({ CI: 'true' }, 'win32')).toBe(1);
    expect(maxWorkersFor({ CI: 'true' }, 'darwin')).toBe(1);
  });

  it('uses two workers on Linux CI and outside CI', () => {
    expect(maxWorkersFor({ CI: 'true' }, 'linux')).toBe(2);
    expect(maxWorkersFor({}, 'win32')).toBe(2);
  });

  it('applies the cap of the current platform to the shared config', () => {
    expect(config.test?.maxWorkers).toBe(
      maxWorkersFor(process.env, process.platform),
    );
  });
});
