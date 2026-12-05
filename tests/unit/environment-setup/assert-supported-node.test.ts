import { describe, expect, it } from 'vitest';

import { assertSupportedNode } from '../../../src/environment-setup/domain/assert-supported-node.ts';
import { MINIMUM_NODE_22 } from '../../../src/environment-setup/domain/minimum-node-version.ts';

describe('assertSupportedNode', () => {
  it('rejects Node 20 and states the minimum version', () => {
    expect(() => {
      assertSupportedNode('v20.11.1');
    }).toThrow(/needs Node\.js \^22\.19\.0 \|\| >=24\.5\.0; found 20\.11\.1/u);
    expect(MINIMUM_NODE_22).toBe('22.19.0');
  });

  it('names both floors when it refuses a version', () => {
    expect(() => {
      assertSupportedNode('23.11.1');
    }).toThrow(/22\.19\.0 or newer on 22\.x.*24\.5\.0 or newer on 24\.x/u);
  });

  it.each([
    '22.19.0',
    'v22.19.0',
    '22.23.1',
    '24.5.0',
    'v24.5.1',
    '24.12.0',
    '25.0.0',
    '100.0.0',
  ])('accepts %s', (version) => {
    expect(() => {
      assertSupportedNode(version);
    }).not.toThrow();
  });

  it.each([
    '22.18.9',
    '22.13.0',
    'v22.0.0',
    '18.20.0',
    '23.0.0',
    '23.11.1',
    '24.0.0',
    '24.4.1',
  ])('rejects %s', (version) => {
    expect(() => {
      assertSupportedNode(version);
    }).toThrow(version.replace(/^v/, ''));
  });

  it('rejects a version it cannot read rather than letting it pass', () => {
    expect(() => {
      assertSupportedNode('banana');
    }).toThrow(/banana/);
  });
});
