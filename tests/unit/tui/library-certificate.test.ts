import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type {
  AssignCertificateMode,
  LibraryScreen,
} from '../../../src/tui/domain/app-state.ts';
import type {
  LibraryCertificateView,
  LibraryEntryView,
} from '../../../src/tui/domain/app-views.ts';
import { STALE_ASSIGNMENT_NOTICE } from '../../../src/tui/domain/certificate-picker.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { createStyle } from '../../../src/tui/render/ansi.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import { renderLibraryScreen } from '../../../src/tui/render/screens/library-screen.ts';
import { renderStatusBar } from '../../../src/tui/render/status-bar.ts';
import { plainContext } from '../../support/render-context.ts';
import { certificateView, validEntry } from '../../support/tui-fixtures.ts';

function screen(
  entries: readonly LibraryEntryView[],
  overrides: Partial<LibraryScreen> = {},
): LibraryScreen {
  return {
    kind: 'library',
    entries,
    cursor: { selected: 0, top: 0 },
    mode: { kind: 'browse' },
    error: null,
    certificateNotice: null,
    timing: RECORDED_TIMING,
    ...overrides,
  };
}

function marked(
  slug: string,
  certificate: Partial<LibraryCertificateView>,
): LibraryEntryView {
  return validEntry(slug, slug, {
    certificate: {
      id: 'c',
      origins: ['https://a.test'],
      label: 'FNMT personal',
      status: 'valid',
      daysLeft: 300,
      ...certificate,
    },
  });
}

function rowOf(view: { body: readonly string[] }, text: string): string {
  return view.body.find((line) => line.includes(text)) ?? '';
}

describe('src/tui/render/screens/library-screen.ts certificate marker', () => {
  it('shows the label and status of a valid assignment', () => {
    const view = renderLibraryScreen(
      screen([marked('alpha', {})]),
      plainContext(),
    );
    expect(rowOf(view, 'alpha')).toContain('FNMT personal');
    expect(rowOf(view, 'alpha')).toContain('✓');
  });

  it('warns about a missing and an expired certificate', () => {
    const view = renderLibraryScreen(
      screen([
        marked('gone', { label: null, status: 'missing', daysLeft: null }),
        marked('old', { label: 'Old one', status: 'expired', daysLeft: 0 }),
        marked('soon', { label: 'Soon', status: 'expiring-soon', daysLeft: 9 }),
      ]),
      plainContext(),
    );
    expect(rowOf(view, 'gone')).toContain('! certificate missing');
    expect(rowOf(view, 'old')).toContain('! Old one (expired)');
    expect(rowOf(view, 'soon')).toContain('Soon');
  });

  it('says the status is unknown when the vault could not be listed', () => {
    const view = renderLibraryScreen(
      screen([
        marked('alpha', { label: null, status: 'unknown', daysLeft: null }),
        validEntry('plain', 'plain'),
      ]),
      plainContext(),
    );
    expect(rowOf(view, 'alpha')).toContain('certificate status unknown');
    expect(rowOf(view, 'plain')).not.toContain('certificate');
  });

  it('leaves the layout alone when no recording has a certificate', () => {
    const view = renderLibraryScreen(
      screen([validEntry('plain', 'plain')]),
      plainContext(),
    );
    expect(view.body.join('\n')).not.toContain('Certificate');
  });

  it('keeps every row inside the frame', () => {
    const context = plainContext();
    const view = renderLibraryScreen(
      screen([
        marked('alpha', {}),
        marked('unk', { label: null, status: 'unknown', daysLeft: null }),
      ]),
      context,
    );
    for (const line of view.body) {
      expect(cellWidth(line)).toBeLessThanOrEqual(context.width);
    }
    expect(view.body.join('\n')).toContain('Certificate');
  });

  it('lists c in the key hints and fits an 80 column bar', () => {
    const view = renderLibraryScreen(
      screen([validEntry('a', 'Alpha')]),
      plainContext(),
    );
    expect(view.hints).toContainEqual({ key: 'c', label: 'cert' });
    const bar = renderStatusBar(view.hints, 80, createStyle(false));
    expect(cellWidth(bar)).toBeLessThanOrEqual(80);
    expect(bar).toContain('c cert');
  });
});

describe('src/tui/render/screens/library-certificate-assign.ts', () => {
  const mode = (
    overrides: Partial<AssignCertificateMode> = {},
  ): AssignCertificateMode => ({
    kind: 'assign-certificate',
    slug: 'alpha',
    hasAssignment: false,
    focus: 'certificate',
    notice: null,
    certificates: [
      certificateView('a', 'Alpha cert'),
      certificateView('b', 'Soon cert', {
        status: 'expiring-soon',
        daysLeft: 10,
      }),
      certificateView('x', 'Old cert', { status: 'expired', daysLeft: 0 }),
    ],
    certificateIndex: 0,
    origins: emptyField(),
    ...overrides,
  });
  const view = (assign: AssignCertificateMode, error: string | null = null) =>
    renderLibraryScreen(
      screen([validEntry('alpha', 'Alpha')], { mode: assign, error }),
      plainContext(),
    );

  it('shows the question, the choice and its position', () => {
    const text = view(mode()).body.join('\n');
    expect(text).toContain('Certificate for "Alpha"');
    expect(text).toContain('◂ No certificate ▸');
    expect(text).toContain('1/4');
  });

  it('shows the chosen certificate with its status and the origins field', () => {
    const text = view(
      mode({ certificateIndex: 2, origins: emptyField('https://a.test') }),
    ).body.join('\n');
    expect(text).toContain('Soon cert (expiring soon (10 days))');
    expect(text).toContain('https://a.test');
    expect(text).toContain('Origins');
  });

  it('marks an expired choice with a warning', () => {
    const text = view(mode({ certificateIndex: 3 })).body.join('\n');
    expect(text).toContain('Old cert (expired)');
    expect(text).toContain('! This certificate is expired');
  });

  it('hides the origins field while "No certificate" is chosen', () => {
    expect(view(mode()).body.join('\n')).not.toContain('Origins');
  });

  it('states a stale assignment', () => {
    const text = view(mode({ notice: STALE_ASSIGNMENT_NOTICE })).body.join(
      '\n',
    );
    expect(text).toContain(STALE_ASSIGNMENT_NOTICE);
  });

  it('shows an inline error below the picker', () => {
    const text = view(
      mode({ certificateIndex: 1 }),
      'Origins must use https.',
    ).body.join('\n');
    expect(text).toContain('✖ Origins must use https.');
  });

  it('offers the picker key hints', () => {
    expect(view(mode()).hints.map((hint) => hint.key)).toEqual([
      'tab',
      '←→',
      'enter',
      'esc',
    ]);
  });
});
