import { describe, expect, it } from 'vitest';

import { describeVaultFailure } from '../../../src/composition/certificate-messages.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { certificateRequestNotice } from '../../../src/tui/domain/certificate-request-notice.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { validEntry } from '../../support/tui-fixtures.ts';

const HOME = '/Users/juanjogonzalez';
const KEY_MISSING = describeVaultFailure(
  { kind: 'key-missing' },
  {
    platform: 'darwin',
    homeFolder: HOME,
    vaultFolder: `${HOME}/Library/Application Support/browser-recorder/certificates`,
  },
);
const ADVICE_TAIL = 'assign it with c in the Library.';
const RENAME_ERROR = 'Rename failed: the name is already used.';
const NOTICE = certificateRequestNotice(['https://secure.test']);

function frameWith(
  error: string,
  size: { columns: number; rows: number },
  entries = [
    validEntry('checkout', 'Checkout AEAT'),
    validEntry('invoices', 'Invoices'),
  ],
): string {
  const state: AppState = {
    ...initialState(),
    screen: {
      kind: 'library',
      entries,
      cursor: { selected: 0, top: 0 },
      mode: { kind: 'browse' },
      error,
      certificateNotice: NOTICE,
      timing: RECORDED_TIMING,
    },
  };
  return renderApp(state, size, false)
    .join(' ')
    .replace(/[│╭╮╰╯─]/gu, ' ')
    .replace(/\s+/gu, ' ');
}

describe('src/tui/render/screens/library-screen.ts notice beside an error', () => {
  for (const columns of [40, 41, 42, 45]) {
    it(`keeps the advice and a two-row error at ${String(columns)}x10`, () => {
      const text = frameWith(RENAME_ERROR, { columns, rows: 10 });
      expect(text).toContain(ADVICE_TAIL);
      expect(text).toContain('used.');
      expect(text).toContain('❯ Checkout AEAT');
    });
  }

  for (const columns of [60, 70, 80]) {
    it(`keeps the advice and the whole vault error at ${String(columns)}x10`, () => {
      const text = frameWith(KEY_MISSING, { columns, rows: 10 });
      expect(text).toContain(ADVICE_TAIL);
      expect(text).toContain('import the certificates again.');
      expect(text).toContain('❯ Checkout AEAT');
    });
  }

  it('keeps the error and the selected row, and the advice in one line, at 50x10', () => {
    const text = frameWith(KEY_MISSING, { columns: 50, rows: 10 });
    expect(text).toContain('import the certificates again.');
    expect(text).toContain('! Certificate requested: see Certificates.');
    expect(text).toContain('❯ Checkout AEAT');
  });

  it('keeps the whole vault error and the selected row, and no notice, when they fill 40x10', () => {
    const text = frameWith(KEY_MISSING, { columns: 40, rows: 10 });
    expect(text).toContain('import the certificates again.');
    expect(text).toContain('❯ Checkout AEAT');
    expect(text).not.toContain('see Certificates');
  });

  for (const size of [
    { columns: 40, rows: 10 },
    { columns: 80, rows: 24 },
  ]) {
    it(`keeps the advice of the notice in an empty library with an error at ${String(size.columns)}x${String(size.rows)}`, () => {
      const text = frameWith('Could not read the recordings.', size, []);
      expect(text).toContain(ADVICE_TAIL);
      expect(text).toContain('Could not read the recordings.');
    });
  }
});
