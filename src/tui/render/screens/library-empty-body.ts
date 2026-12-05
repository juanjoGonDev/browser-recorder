import { BROWSER_REQUIRED_REASON } from '../../domain/browser-required.ts';
import { cuttableBlock, fitBody, type BodyBlock } from '../fit-body.ts';
import { noticeBlock } from '../notice-fit.ts';
import type { RenderContext } from '../screen-view.ts';
import { indentedErrorLines } from './wrapped-error.ts';

/**
 * The error is required; then the empty-state message, its hint, the notice
 * advice and the notice origins give way from the last to the first. Blank
 * lines are spacers and always go first.
 */
const NOTICE_ORIGINS_RANK = 2;
const NOTICE_ADVICE_RANK = 5;
const HINT_RANK = 6;
const MESSAGE_RANK = 7;
const SPACER_LINE = [''];
const INDENT = 2;

interface EmptyLibrary {
  readonly error: string | null;
  readonly certificateNotice: string | null;
  readonly isListingFailed?: boolean;
}

/**
 * The blocks of the Library without recordings: "No recordings yet." and its
 * hint stay whenever they fit beside the error, and the notice takes the
 * fullest form that fits around them.
 */
export function emptyLibraryBlocks(
  screen: EmptyLibrary,
  context: RenderContext,
): BodyBlock[] {
  const { style } = context;
  const create = context.isBrowserAvailable
    ? `  Press ${style.accent('n')} to create your first recording.`
    : `  ${style.muted(BROWSER_REQUIRED_REASON)}`;
  const errorLines = indentedErrorLines(screen.error, INDENT, context);
  // A listing that failed proves nothing about the folder, so the empty-state
  // text is left out instead of claiming there are no recordings.
  const isUnknown = screen.isListingFailed === true;
  return [
    { lines: isUnknown ? [] : SPACER_LINE, rank: MESSAGE_RANK },
    {
      lines: isUnknown ? [] : [`  ${style.bold('No recordings yet.')}`],
      rank: MESSAGE_RANK,
    },
    { lines: isUnknown ? [] : [create], rank: HINT_RANK },
    {
      lines: errorLines.length > 0 && !isUnknown ? SPACER_LINE : [],
      rank: MESSAGE_RANK,
    },
    cuttableBlock(errorLines, context.width),
    ...noticeBlock(screen.certificateNotice, context, {
      origins: NOTICE_ORIGINS_RANK,
      advice: NOTICE_ADVICE_RANK,
    }),
  ];
}

export function emptyLibraryBody(
  screen: EmptyLibrary,
  context: RenderContext,
): string[] {
  return fitBody(emptyLibraryBlocks(screen, context), context.height);
}
