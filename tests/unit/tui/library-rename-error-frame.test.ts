import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { validEntry } from '../../support/tui-fixtures.ts';

const COLLISION = 'A recording named "Invoices" already exists.';
const LONG_ERROR = `${COLLISION} ${COLLISION} ${COLLISION}`;

function renaming(
  error: string,
  size: { columns: number; rows: number },
): string {
  const state: AppState = {
    ...initialState(),
    screen: {
      kind: 'library',
      entries: [
        validEntry('checkout', 'Checkout AEAT'),
        validEntry('invoices', 'Invoices'),
      ],
      cursor: { selected: 0, top: 0 },
      mode: { kind: 'rename', field: emptyField('Checkout AEAT') },
      error,
      certificateNotice: null,
      timing: RECORDED_TIMING,
    },
  };
  return renderApp(state, size, false)
    .join(' ')
    .replace(/[│╭╮╰╯─]/gu, ' ')
    .replace(/\s+/gu, ' ');
}

describe('src/tui/render/screens/library-screen.ts rename errors', () => {
  for (const size of [
    { columns: 80, rows: 24 },
    { columns: 40, rows: 10 },
  ]) {
    it(`shows the collision error beside the rename field at ${String(size.columns)}x${String(size.rows)}`, () => {
      const text = renaming(COLLISION, size);
      expect(text).toContain('✖ A recording named "Invoices"');
      expect(text).toContain('already exists.');
      expect(text).toContain('Rename: Check');
    });
  }

  it('keeps the rename field when a long error fills a short frame', () => {
    const text = renaming(LONG_ERROR, { columns: 40, rows: 10 });
    expect(text).toContain('Rename: Check');
    expect(text).toContain('✖ A recording named');
  });
});
