import { describe, expect, it } from 'vitest';

import { assertSupportedNode } from '../../../src/environment-setup/domain/assert-supported-node.ts';
import { MINIMUM_NODE } from '../../../src/environment-setup/domain/minimum-node-version.ts';

describe('assertSupportedNode', () => {
  it('rejects Node 20 and states the minimum version', () => {
    expect(() => {
      assertSupportedNode('v20.11.1');
    }).toThrow(/22\.19/);
    expect(MINIMUM_NODE).toBe('22.19.0');
  });

  it.each(['22.19.0', 'v22.19.0', '22.23.1', '23.0.0', '24.1.2', '100.0.0'])(
    'accepts %s',
    (version) => {
      expect(() => {
        assertSupportedNode(version);
      }).not.toThrow();
    },
  );

  it.each(['22.18.9', '22.13.0', 'v22.0.0', '18.20.0'])(
    'rejects %s',
    (version) => {
      expect(() => {
        assertSupportedNode(version);
      }).toThrow(version.replace(/^v/, ''));
    },
  );

  it('rejects a version it cannot read rather than letting it pass', () => {
    expect(() => {
      assertSupportedNode('banana');
    }).toThrow(/banana/);
  });
});
