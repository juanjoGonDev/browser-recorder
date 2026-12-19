import { describe, expect, it } from 'vitest';

import { cellWidth } from '../../../src/tui/render/layout.ts';
import { warningLines } from '../../../src/tui/render/warning-lines.ts';
import { plainContext } from '../../support/render-context.ts';

describe('src/tui/render/warning-lines.ts wide cautions', () => {
  it('cuts the middle of a wide caution and keeps its end', () => {
    const text = `${'a'.repeat(80)} expires in 5 days.`;
    const line = warningLines([text], plainContext({ width: 40 })).join('');
    expect(cellWidth(line)).toBeLessThanOrEqual(40);
    expect(line.startsWith('! aaaa')).toBe(true);
    expect(line.endsWith('expires in 5 days.')).toBe(true);
    expect(line).toContain('…');
  });

  it('keeps the end of a caution on a very narrow screen too', () => {
    const line = warningLines(
      [`${'b'.repeat(80)} in 5 days.`],
      plainContext({ width: 20 }),
    ).join('');
    expect(cellWidth(line)).toBeLessThanOrEqual(20);
    expect(line.endsWith('5 days.')).toBe(true);
  });
});
