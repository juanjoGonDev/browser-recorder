import { describe, expect, it } from 'vitest';

import type { ChangesScreen } from '../../../src/tui/domain/app-state.ts';
import type { ChangeView } from '../../../src/tui/domain/app-views.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import { renderChangesScreen } from '../../../src/tui/render/screens/changes-screen.ts';
import { plainContext } from '../../support/render-context.ts';

function change(overrides: Partial<ChangeView> = {}): ChangeView {
  return {
    slug: 'booking-site',
    file: 'a.json',
    at: '2026-12-09T10:05:00.000Z',
    client: 'Claude-Code',
    tool: 'update',
    changed: 2,
    note: 'adapt dates',
    diff: ['~ step 3: url', '+ step 5: click Book'],
    ...overrides,
  };
}

function changes(overrides: Partial<ChangesScreen> = {}): ChangesScreen {
  return {
    kind: 'changes',
    entries: [
      change(),
      change({ client: 'TUI', tool: 'restore', file: 'b.json' }),
    ],
    selected: 0,
    mode: 'list',
    error: null,
    notice: null,
    isLoading: false,
    ...overrides,
  };
}

function render(screen: ChangesScreen, height = 21) {
  return renderChangesScreen(screen, plainContext({ height }));
}

describe('src/tui/render/screens/changes-screen.ts', () => {
  it('lists each change with when, who, which recording, what and how much', () => {
    const lines = render(changes()).body;

    const first = lines.find((line) => line.includes('Claude-Code')) ?? '';
    expect(first).toMatch(
      /❯ 12-09 10:05\s+Claude-Code\s+booking-site\s+update\s+2 changed\s+adapt dates/u,
    );
    expect(
      lines.some((line) =>
        /^ {4}12-09 10:05\s+TUI\s+booking-site\s+restore/u.test(line),
      ),
    ).toBe(true);
  });

  it('keeps every row within an 80 column terminal, key hints included', () => {
    const long = change({
      client: 'c'.repeat(80),
      slug: 's'.repeat(80),
      note: 'n'.repeat(200),
    });
    const view = render(changes({ entries: [long] }));

    for (const line of view.body)
      expect(cellWidth(line)).toBeLessThanOrEqual(76);
    const hints = view.hints.map((hint) => `${hint.key} ${hint.label}`);
    expect(cellWidth(` ${hints.join('  ')}`)).toBeLessThanOrEqual(80);
    expect(hints).toContain('r restore');
  });

  it('keeps the selected row in sight in a long list', () => {
    const many = Array.from({ length: 40 }, (_, index) =>
      change({ note: `note ${String(index)}` }),
    );

    const view = render(changes({ entries: many, selected: 35 }), 10);

    expect(view.body.join('\n')).toContain('note 35');
    expect(view.body.length).toBeLessThanOrEqual(10);
  });

  it('strips control sequences a client put in a note or a diff line', () => {
    const hostile = change({
      note: 'ok\u001b[31mred',
      diff: ['~ \u001b]0;title\u0007step'],
    });

    const list = render(changes({ entries: [hostile] })).body.join('\n');
    const detail = render(
      changes({ entries: [hostile], mode: 'detail' }),
    ).body.join('\n');

    expect(list).not.toContain('\u001b');
    expect(detail).not.toContain('\u001b');
  });

  it('shows the detail with the diff of the selected change', () => {
    const view = render(changes({ mode: 'detail' }));
    const text = view.body.join('\n');

    expect(text).toContain('booking-site');
    expect(text).toContain('adapt dates');
    expect(text).toContain('~ step 3: url');
    expect(text).toContain('+ step 5: click Book');
    expect(view.hints.map((hint) => hint.key)).toEqual(['r', 'esc']);
  });

  it('cuts a diff that does not fit and says how much is left', () => {
    const diff = Array.from(
      { length: 50 },
      (_, index) => `~ step ${String(index)}`,
    );

    const view = render(
      changes({ entries: [change({ diff })], mode: 'detail' }),
      12,
    );

    expect(view.body.length).toBeLessThanOrEqual(12);
    expect(view.body.join('\n')).toMatch(/and \d+ more/u);
  });

  it('asks before restoring, naming the recording', () => {
    const view = render(changes({ mode: 'confirm-restore' }));

    expect(view.body.join('\n')).toContain(
      'Put back the version before this change in "booking-site"?',
    );
    expect(view.hints.map((hint) => hint.key)).toEqual(['y', 'n']);
  });

  it('says so when there is no history, while loading and on a notice or an error', () => {
    const empty = render(changes({ entries: [] })).body.join('\n');
    const loading = render(changes({ entries: [], isLoading: true })).body.join(
      '\n',
    );
    const noted = render(changes({ notice: 'Restored.' })).body.join('\n');
    const failed = render(changes({ error: 'Nope.' })).body.join('\n');

    expect(empty).toContain('No recording has been changed yet');
    expect(loading).toContain('Loading');
    expect(noted).toContain('Restored.');
    expect(failed).toContain('Nope.');
  });
});
