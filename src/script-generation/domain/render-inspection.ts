import type { Target } from '../../shared/domain/locator.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import { jsNumber } from './js-literal.ts';
import { pageVariable, renderTarget } from './render-target.ts';

const FIRST_PAGE = 'page1';

/** Where a script stops to look at the page instead of running a step. */
export interface Inspection {
  /** The step, by run order, that must not run: the page is read before it. */
  readonly stopBefore: number;
  /** Narrows the reading to one element; `null` reads the whole page. */
  readonly scope?: Target | null;
}

/**
 * A tab a step opens does not exist before the step, so the page that opens it
 * is the one to look at.
 */
function pageToInspect(event: RecordingEvent): string {
  if (event.kind === 'page-opened') {
    return pageVariable(event.openerPageId ?? FIRST_PAGE);
  }
  return pageVariable(event.pageId);
}

/** Refuses a step the recording does not have, before any code is written. */
function assertInspectable(inspection: Inspection, steps: number): void {
  const { stopBefore } = inspection;
  if (!Number.isInteger(stopBefore) || stopBefore < 0 || stopBefore >= steps) {
    throw new RangeError(
      `Cannot stop before step ${jsNumber(Number.isInteger(stopBefore) ? stopBefore : -1)}: the recording has ${jsNumber(steps)} steps.`,
    );
  }
}

/**
 * The reading goes right after the marker of the step: the progress shows the
 * step as reached, and nothing of the step itself has run.
 */
export function withInspection(
  lines: readonly string[],
  step: { readonly event: RecordingEvent; readonly index: number },
  inspection: Inspection | undefined,
): string[] {
  const { event, index } = step;
  if (inspection?.stopBefore !== index) return [...lines];
  const markAt = lines.findIndex((line) =>
    line.endsWith(`rt.mark(${jsNumber(index)});`),
  );
  const page = pageToInspect(event);
  const scope =
    inspection.scope === undefined || inspection.scope === null
      ? 'null'
      : renderTarget(page, inspection.scope);
  return [
    ...lines.slice(0, markAt + 1),
    `await inspectPage(close, ${page}, ${scope});`,
    ...lines.slice(markAt + 1),
  ];
}

/** An option object without a step asks for nothing; one with a bad step throws. */
export function inspectionOf(
  options: Partial<Inspection> | undefined,
  steps: number,
): Inspection | undefined {
  if (options?.stopBefore === undefined) return undefined;
  const inspection = { ...options, stopBefore: options.stopBefore };
  assertInspectable(inspection, steps);
  return inspection;
}
