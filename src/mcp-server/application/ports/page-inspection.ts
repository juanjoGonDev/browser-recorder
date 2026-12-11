import type { Locator } from '../../../shared/domain/locator.ts';
import type { ReplayTimingChoice } from '../../domain/tool-arguments.ts';
import type { StepView } from './step-view.ts';

export interface InspectRequest {
  /** The step, counted from 0 in run order, the page is read before. */
  readonly stopBefore: number;
  readonly timing: ReplayTimingChoice;
  /** As the client sent them; the resolver checks them before any browser. */
  readonly inputs: Readonly<Record<string, unknown>>;
  /** Reads only inside the element this locator finds; `null` reads the page. */
  readonly scope: Locator | null;
  /** Aborting it cancels the run; the promise still settles once released. */
  readonly signal: AbortSignal;
}

/** One way to find an element and how many elements it finds right now. */
export interface InspectedLocator {
  readonly locator: string;
  readonly matches: number;
}

export interface InspectedElement {
  readonly tag: string;
  readonly role: string;
  readonly name: string;
  readonly text: string;
  readonly testId: string | null;
  readonly isDisabled: boolean;
  readonly data: readonly { readonly name: string; readonly value: string }[];
  readonly locators: readonly InspectedLocator[];
}

/** Three or more similar visible siblings, such as the slots of a calendar. */
export interface InspectedGroup {
  readonly selector: string;
  readonly count: number;
  readonly samples: readonly string[];
  /** How many elements the selector finds in the whole page. */
  readonly matches: number;
}

export type NotReachedReason = 'skipped' | 'failed' | 'cancelled' | 'never-ran';

/** The page before a step, or why the run never got there. Text is redacted. */
export type PageInspection =
  | {
      readonly isReached: true;
      readonly step: number;
      /** Origin and path only. */
      readonly url: string;
      readonly isScoped: boolean;
      readonly snapshot: string;
      readonly candidates: readonly InspectedElement[];
      readonly groups: readonly InspectedGroup[];
    }
  | {
      readonly isReached: false;
      readonly step: number;
      readonly reason: NotReachedReason;
      readonly message: string;
      /** The step that broke the run on its way, when one did. */
      readonly failedStep: StepView | null;
    };
