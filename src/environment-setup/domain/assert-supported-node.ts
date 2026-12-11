import { MINIMUM_NODE_22, MINIMUM_NODE_24 } from './minimum-node-version.ts';

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)/;
const SUPPORTED_RANGE = `^${MINIMUM_NODE_22} || >=${MINIMUM_NODE_24}`;
const NODE_22 = 22;
const NODE_24 = 24;

function parse(version: string): readonly number[] | null {
  const match = VERSION.exec(version);
  return match === null ? null : match.slice(1).map(Number);
}

function isAtLeast(parts: readonly number[], minimum: string): boolean {
  const required = parse(minimum) ?? [];
  for (const [position, floor] of required.entries()) {
    const actual = parts[position] ?? 0;
    if (actual !== floor) return actual > floor;
  }
  return true;
}

/**
 * The CA list API reached 22.x as a backport and 24.x at 24.5.0; the 23.x line
 * never got it, so a plain "newer than" comparison would let those through.
 */
function isSupported(parts: readonly number[]): boolean {
  const [major = 0] = parts;
  if (major === NODE_22) return isAtLeast(parts, MINIMUM_NODE_22);
  if (major === NODE_24) return isAtLeast(parts, MINIMUM_NODE_24);
  return major > NODE_24;
}

/** Throws a message stating the supported range and both floors when Node is unsupported. */
export function assertSupportedNode(version: string): void {
  const parts = parse(version);
  if (parts === null || !isSupported(parts)) {
    throw new Error(
      `browser-recorder needs Node.js ${SUPPORTED_RANGE}; found ${version.replace(/^v/, '')}. ` +
        `Supported: ${MINIMUM_NODE_22} or newer on 22.x, ${MINIMUM_NODE_24} or newer on 24.x and later ` +
        '(23.x and 24.0 to 24.4 lack the CA list API).',
    );
  }
}
