import { describe, expect, it } from 'vitest';

import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { createStyle } from '../../../src/tui/render/ansi.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import { renameRow } from '../../../src/tui/render/rename-row.ts';

const plain = createStyle(false);
const POSITION = 'recorded timing · 1/2';
const LONG =
  'Presentación del modelo 303 de IVA trimestral para la sociedad Ejemplo SL 2026';

function row(
  field: ReturnType<typeof emptyField>,
  width: number,
  position = POSITION,
): string {
  return renameRow({ field, position, width }, plain);
}

describe('src/tui/render/rename-row.ts', () => {
  it('shows the value, the cursor and the position when all of them fit', () => {
    const shown = row(emptyField('Checkout'), 60);
    expect(shown.startsWith('Rename: Checkout▏')).toBe(true);
    expect(shown.endsWith(POSITION)).toBe(true);
    expect(cellWidth(shown)).toBe(60);
  });

  it('drops the position before it clips the edited end', () => {
    const shown = row(emptyField('Checkout AEAT'), 36);
    expect(shown).toBe('Rename: Checkout AEAT▏');
    expect(shown).not.toContain('timing');
  });

  it('cuts the start of a value that is longer than the row, with a leading marker', () => {
    const shown = row(emptyField(LONG), 36);
    expect(shown.startsWith('Rename: …')).toBe(true);
    expect(shown.endsWith('Ejemplo SL 2026▏')).toBe(true);
    expect(cellWidth(shown)).toBeLessThanOrEqual(36);
  });

  it('keeps the cursor in view when it is far from the end', () => {
    const shown = row({ value: LONG, cursor: 3 }, 36);
    expect(shown).toContain('▏');
    expect(shown.startsWith('Rename: …')).toBe(true);
    expect(shown.endsWith('…')).toBe(true);
    expect(cellWidth(shown)).toBeLessThanOrEqual(36);
  });

  it('keeps the character before the cursor, the one Backspace deletes', () => {
    const shown = row({ value: LONG, cursor: 3 }, 36);
    expect(shown.startsWith('Rename: …e▏sentaci')).toBe(true);
    expect(shown.endsWith('…')).toBe(true);
    expect(cellWidth(shown)).toBeLessThanOrEqual(36);
  });

  it('needs no leading marker when that character is the first one', () => {
    const shown = row({ value: LONG, cursor: 1 }, 36);
    expect(shown.startsWith('Rename: P▏resentaci')).toBe(true);
    expect(shown.endsWith('…')).toBe(true);
  });

  it('keeps a double-width character before the cursor inside the row', () => {
    const value = '請求書の自動化テスト月次締め処理の確認用の証明書です';
    const shown = row({ value, cursor: 4 }, 36);
    expect(shown.startsWith('Rename: …の▏自')).toBe(true);
    expect(cellWidth(shown)).toBeLessThanOrEqual(36);
  });

  it('keeps the character before a cursor that sits on the edge of the end window', () => {
    const value = 'a'.repeat(10) + 'b'.repeat(40);
    for (let cursor = 0; cursor <= value.length; cursor += 1) {
      const shown = row({ value, cursor }, 36);
      const before = value.slice(Math.max(cursor - 1, 0), cursor);
      expect(shown, `cursor ${String(cursor)}`).toContain(`${before}▏`);
      expect(cellWidth(shown)).toBeLessThanOrEqual(36);
    }
  });

  it('counts double-width characters as two cells', () => {
    const value = '請求書の自動化テスト月次締め処理の確認用の証明書です';
    const shown = row(emptyField(value), 36);
    expect(shown.endsWith('証明書です▏')).toBe(true);
    expect(cellWidth(shown)).toBeLessThanOrEqual(36);
  });

  it('paints the cursor in reverse video when color is on', () => {
    const shown = renameRow(
      { field: emptyField('ab'), position: '', width: 40 },
      createStyle(true),
    );
    expect(shown).toContain('\u001b[7m \u001b[27m');
  });
});
