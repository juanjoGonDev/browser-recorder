import type { NewRecordingScreen } from '../../domain/app-state.ts';
import { renderField } from '../field-view.ts';
import type { RenderContext, ScreenView } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import {
  REQUIRED,
  SPACER,
  cuttableBlock,
  fitBody,
  type BodyBlock,
} from '../fit-body.ts';
import { pickerBlocks } from './browser-pickers.ts';
import {
  certificatePickerBlocks,
  type PickerFocus,
} from './certificate-picker-lines.ts';
import { indentedErrorLines, wrappedErrorLines } from './wrapped-error.ts';

const FIELD_INDENT = 4;
const URL_HELP = 'Leave the URL empty to start on a blank page.';

function fieldLine(
  screen: NewRecordingScreen,
  which: 'name' | 'url',
  context: RenderContext,
): string {
  const { style } = context;
  const isFocused = screen.focus === which;
  const text = renderField(
    {
      field: which === 'name' ? screen.name : screen.startUrl,
      width: context.width - FIELD_INDENT,
      isFocused,
      placeholder:
        which === 'name' ? 'e.g. Checkout flow' : 'https://example.com',
    },
    style,
  );
  const bar = isFocused ? style.accent('▌') : style.muted('│');
  return `  ${bar} ${text}`;
}

function label(
  text: string,
  isFocused: boolean,
  context: RenderContext,
): string {
  const { style } = context;
  return `  ${isFocused ? style.bold(text) : style.muted(text)}`;
}

const FIELD_RANK = 4;
const SPACE: BodyBlock = { lines: [''], rank: SPACER };

function fieldBlock(
  screen: NewRecordingScreen,
  which: 'name' | 'url',
  context: RenderContext,
): BodyBlock {
  const isName = which === 'name';
  const title = isName ? 'Name' : 'Start URL (optional)';
  const isFocused = screen.focus === which;
  const field = fieldLine(screen, which, context);
  return {
    lines: [label(title, isFocused, context), field],
    rank: isFocused ? REQUIRED : FIELD_RANK,
    ...(isFocused ? { compact: [field] } : {}),
  };
}

function messageBlock(
  screen: NewRecordingScreen,
  context: RenderContext,
): BodyBlock {
  const { style } = context;
  if (screen.error === null) {
    return { lines: [`  ${style.muted(URL_HELP)}`], rank: FIELD_RANK };
  }
  const wrapped = wrappedErrorLines(screen.error, context.width - 2, context);
  const lines =
    wrapped.length > 0
      ? indentedErrorLines(screen.error, 2, context)
      : [`  ${style.danger('✖')} ${style.danger(screen.error)}`];
  return cuttableBlock(lines, context.width);
}

export function renderNewRecordingScreen(
  screen: NewRecordingScreen,
  context: RenderContext,
): ScreenView {
  return {
    title: 'New recording',
    body: fitBody(
      [
        SPACE,
        fieldBlock(screen, 'name', context),
        SPACE,
        fieldBlock(screen, 'url', context),
        SPACE,
        ...pickerBlocks(screen, screen.focus, context),
        ...certificatePickerBlocks(screen, certificateFocus(screen), context),
        SPACE,
        messageBlock(screen, context),
      ],
      context.height,
    ),
    hints: hintsFor(screen),
  };
}

function certificateFocus(screen: NewRecordingScreen): PickerFocus {
  return screen.focus === 'certificate' || screen.focus === 'origins'
    ? screen.focus
    : null;
}

function hintsFor(screen: NewRecordingScreen): KeyHint[] {
  const isPicker =
    screen.focus === 'browser' ||
    screen.focus === 'profile' ||
    screen.focus === 'certificate';
  return [
    { key: 'tab', label: 'next field' },
    ...(isPicker ? [{ key: '←→', label: 'change' }] : []),
    { key: 'enter', label: 'start recording' },
    { key: 'esc', label: 'back' },
  ];
}
