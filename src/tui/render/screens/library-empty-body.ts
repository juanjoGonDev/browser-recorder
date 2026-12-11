import { BROWSER_REQUIRED_REASON } from '../../domain/browser-required.ts';
import { cuttableBlock, type BodyBlock } from '../fit-body.ts';
import { noticeBlock } from '../notice-fit.ts';
import type { RenderContext } from '../screen-view.ts';
import { indentedErrorLines } from './wrapped-error.ts';

/**
 * The error is required; then the empty-state or loading message, its hint,
 * the notice advice and the notice origins give way from the last to the
 * first. Blank lines are spacers and always go first.
 */
const NOTICE_ORIGINS_RANK = 2;
const NOTICE_ADVICE_RANK = 5;
const HINT_RANK = 6;
const MESSAGE_RANK = 7;
const SPACER_LINE = [''];
const INDENT = 2;
const LOADING_TEXT = 'Loading recordings…';

interface EmptyLibrary {
  readonly error: string | null;
  readonly certificateNotice: string | null;
  readonly isListingFailed?: boolean;
  readonly isLoading?: boolean;
}

interface ListState {
  readonly message: string[];
  readonly hint: string[];
}

function createHint(context: RenderContext): string {
  const { style } = context;
  return context.isBrowserAvailable
    ? `  Press ${style.accent('n')} to create your first recording.`
    : `  ${style.muted(BROWSER_REQUIRED_REASON)}`;
}

/** What the body may say about the recordings, given how the listing went. */
function listStateOf(screen: EmptyLibrary, context: RenderContext): ListState {
  const { style } = context;
  // A listing that failed proves nothing about the folder, so the empty-state
  // text is left out instead of claiming there are no recordings.
  if (screen.isListingFailed === true) return { message: [], hint: [] };
  // Nothing was read yet: the hint to create a first recording would mislead.
  if (screen.isLoading === true) {
    return { message: [`  ${style.muted(LOADING_TEXT)}`], hint: [] };
  }
  return {
    message: [`  ${style.bold('No recordings yet.')}`],
    hint: [createHint(context)],
  };
}

/**
 * The blocks of the Library without recordings to show: while they load a
 * loading line, then "No recordings yet." and its hint, which stay whenever
 * they fit beside the error, and the notice takes the fullest form that fits
 * around them.
 */
export function emptyLibraryBlocks(
  screen: EmptyLibrary,
  context: RenderContext,
): BodyBlock[] {
  const errorLines = indentedErrorLines(screen.error, INDENT, context);
  const { message, hint } = listStateOf(screen, context);
  const hasMessage = message.length > 0;
  return [
    { lines: hasMessage ? SPACER_LINE : [], rank: MESSAGE_RANK },
    { lines: message, rank: MESSAGE_RANK },
    { lines: hint, rank: HINT_RANK },
    {
      lines: errorLines.length > 0 && hasMessage ? SPACER_LINE : [],
      rank: MESSAGE_RANK,
    },
    cuttableBlock(errorLines, context.width),
    ...noticeBlock(screen.certificateNotice, context, {
      origins: NOTICE_ORIGINS_RANK,
      advice: NOTICE_ADVICE_RANK,
    }),
  ];
}
