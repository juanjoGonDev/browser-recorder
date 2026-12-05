import { BROWSER_REQUIRED_REASON } from '../../domain/browser-required.ts';
import { REQUIRED, fitBody } from '../fit-body.ts';
import { fitNotice } from '../notice-fit.ts';
import type { RenderContext } from '../screen-view.ts';
import { indentedErrorLines } from './wrapped-error.ts';

const TEXT_RANK = 2;
const NOTICE_RANK = 5;
const INDENT = 2;

interface EmptyLibrary {
  readonly error: string | null;
  readonly certificateNotice: string | null;
}

/**
 * The Library without recordings. The error stays whole and the notice keeps
 * its advice; the invitation to record and the blank lines give way first.
 */
export function emptyLibraryBody(
  screen: EmptyLibrary,
  context: RenderContext,
): string[] {
  const { style } = context;
  const create = context.isBrowserAvailable
    ? `  Press ${style.accent('n')} to create your first recording.`
    : `  ${style.muted(BROWSER_REQUIRED_REASON)}`;
  const errorLines = indentedErrorLines(screen.error, INDENT, context);
  const notice =
    screen.certificateNotice === null
      ? []
      : fitNotice(screen.certificateNotice, context.height, context);
  return fitBody(
    [
      { lines: [''], rank: TEXT_RANK },
      { lines: [`  ${style.bold('No recordings yet.')}`], rank: TEXT_RANK },
      { lines: [create], rank: TEXT_RANK },
      { lines: errorLines.length > 0 ? [''] : [], rank: TEXT_RANK },
      { lines: errorLines, rank: REQUIRED },
      { lines: notice, rank: NOTICE_RANK },
    ],
    context.height,
  );
}
