import type { BrowserOptionView } from '../../domain/app-views.ts';
import type {
  BrowserPicker,
  PickerField,
} from '../../domain/browser-picker.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import { REQUIRED, type BodyBlock } from '../fit-body.ts';
import type { RenderContext } from '../screen-view.ts';
import {
  NOTE_RANK,
  PICKER_TITLE_WIDTH,
  UNFOCUSED_RANK,
} from './picker-layout.ts';

const LABEL_WIDTH = PICKER_TITLE_WIDTH;

interface PickerRow {
  readonly title: string;
  readonly value: string;
  readonly position: string;
  readonly isFocused: boolean;
}

function pickerLine(row: PickerRow, context: RenderContext): string {
  const { style } = context;
  const title = row.title.padEnd(LABEL_WIDTH);
  const value = row.isFocused ? `◂ ${row.value} ▸` : row.value;
  const head = row.isFocused ? style.bold(title) : style.muted(title);
  const shown = row.isFocused ? style.accent(value) : value;
  return `  ${head}${shown} ${style.muted(row.position)}`;
}

function position(index: number, count: number): string {
  return `${String(index + 1)}/${String(count)}`;
}

/** The form fields that are not pickers, for a caller sharing the focus. */
type OtherFocus = 'name' | 'url' | 'certificate' | 'origins';

function rowsOf(
  screen: BrowserPicker,
  browsers: readonly BrowserOptionView[],
  focus: PickerField | OtherFocus,
): PickerRow[] {
  const browser = browsers[screen.browserIndex];
  const profile = browser?.profiles[screen.profileIndex];
  return [
    {
      title: 'Browser',
      value: sanitize(browser?.label ?? ''),
      position: position(screen.browserIndex, browsers.length),
      isFocused: focus === 'browser',
    },
    {
      title: 'Profile',
      value: sanitize(profile?.label ?? ''),
      position: position(screen.profileIndex, browser?.profiles.length ?? 0),
      isFocused: focus === 'profile',
    },
  ];
}

function messageBlock(text: string): BodyBlock[] {
  return [{ lines: [`  ${text}`], rank: UNFOCUSED_RANK }];
}

/** The browser and profile rows, then the note of the chosen profile. */
export function pickerBlocks(
  screen: BrowserPicker,
  focus: PickerField | OtherFocus,
  context: RenderContext,
): BodyBlock[] {
  const { style } = context;
  const { browsers } = screen;
  if (browsers === null)
    return messageBlock(style.muted('Detecting browsers…'));
  const browser = browsers[screen.browserIndex];
  if (browser === undefined) {
    return messageBlock(style.warning('No browser detected'));
  }
  const note = browser.profiles[screen.profileIndex]?.note ?? null;
  return [
    ...rowsOf(screen, browsers, focus).map((row) => ({
      lines: [pickerLine(row, context)],
      rank: row.isFocused ? REQUIRED : UNFOCUSED_RANK,
    })),
    ...(note === null
      ? []
      : [
          {
            lines: [`  ${style.warning(`! ${sanitize(note)}`)}`],
            rank: NOTE_RANK,
          },
        ]),
  ];
}

/** The same rows as plain lines, for a screen that never has to shrink them. */
export function renderPickers(
  screen: BrowserPicker,
  focus: PickerField | OtherFocus,
  context: RenderContext,
): string[] {
  return pickerBlocks(screen, focus, context).flatMap((block) => block.lines);
}
