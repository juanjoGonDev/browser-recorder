import type {
  InspectedElement,
  InspectedGroup,
  InspectedLocator,
  NotReachedReason,
  PageInspection,
} from '../mcp-server/application/ports/page-inspection.ts';
import type { ReplayProgress } from '../replay/domain/replay-progress.ts';
import {
  cleanLogText,
  cleanLogUrl,
} from '../replay-run-log/domain/clean-log-text.ts';
import { buildRunLog } from '../replay-run-log/domain/build-run-log.ts';
import {
  collectTypedValues,
  createRedactor,
  prepareValues,
  type ValueRedactor,
} from '../replay-run-log/domain/redact-values.ts';
import { summarizeRunLog } from '../replay-run-log/domain/summarize-run-log.ts';
import type { Recording } from '../shared/domain/recording.ts';
import { flattenSteps } from '../shared/domain/recording-event.ts';
import type { InputValues } from '../shared/domain/recording-inputs.ts';
import { reduceUrl } from '../shared/domain/reduce-url.ts';
import { RECORDED_TIMING } from '../shared/domain/replay-timing.ts';
import { sanitize } from '../shared/domain/terminal-text.ts';
import { toFinishedRun } from './run-log-wiring.ts';

/** What a hostile or huge page may make the result hold. */
const MAX_SNAPSHOT_LENGTH = 16 * 1024;
const MAX_CANDIDATES = 50;
const MAX_GROUPS = 20;
const MAX_LOCATORS = 3;
const MAX_SAMPLES = 3;
const MAX_DATA = 5;
const MAX_TEXT_LENGTH = 200;
const EPOCH = new Date(0);

const MESSAGES: Readonly<Record<NotReachedReason, string>> = {
  skipped:
    'The step sits in a branch or a loop the run did not take, so its page never showed up.',
  failed: 'The run failed before it reached the step.',
  cancelled: 'The inspection was cancelled before it reached the step.',
  'never-ran': 'The run ended without reaching the step.',
};

export interface InspectContext {
  readonly recording: Recording;
  /** The values the run used; text is redacted from everything shown. */
  readonly inputs: InputValues;
  readonly stopBefore: number;
}

type Fields = Readonly<Record<string, unknown>>;
type Clean = (text: string) => string;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function listOf(value: unknown, limit: number): readonly unknown[] {
  return Array.isArray(value) ? (value as unknown[]).slice(0, limit) : [];
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function countOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.trunc(value))
    : 0;
}

/** Every text a page returns is redacted like a run log, then made printable. */
function cleaner(context: InspectContext): ValueRedactor {
  const { recording, inputs } = context;
  const declared = recording.inputs ?? [];
  const supplied = Object.entries(inputs)
    .filter(([name]) => declared.find((i) => i.name === name)?.type !== 'date')
    .flatMap(([, value]) => (typeof value === 'string' ? [value] : []));
  return createRedactor(
    prepareValues(collectTypedValues(flattenSteps(recording.events)), supplied),
  );
}

function locatorOf(raw: unknown, clean: Clean): InspectedLocator | null {
  const locator = isFields(raw) ? textOf(raw['locator']) : null;
  if (locator === null || !isFields(raw)) return null;
  return {
    locator: clean(locator.slice(0, MAX_TEXT_LENGTH)),
    matches: countOf(raw['matches']),
  };
}

function dataOf(raw: unknown, clean: Clean) {
  return listOf(raw, MAX_DATA).flatMap((pair) => {
    const [name, value] = Array.isArray(pair) ? (pair as unknown[]) : [];
    if (typeof name !== 'string' || typeof value !== 'string') return [];
    return [{ name: clean(name), value: clean(value) }];
  });
}

function elementOf(raw: unknown, clean: Clean): InspectedElement | null {
  if (!isFields(raw)) return null;
  const cut = (key: string): string =>
    clean((textOf(raw[key]) ?? '').slice(0, MAX_TEXT_LENGTH));
  const testId = textOf(raw['testId']);
  return {
    tag: cut('tag'),
    role: cut('role'),
    name: cut('name'),
    text: cut('text'),
    testId: testId === null ? null : clean(testId.slice(0, MAX_TEXT_LENGTH)),
    isDisabled: raw['isDisabled'] === true,
    data: dataOf(raw['data'], clean),
    locators: listOf(raw['locators'], MAX_LOCATORS).flatMap((entry) => {
      const found = locatorOf(entry, clean);
      return found === null ? [] : [found];
    }),
  };
}

function groupOf(raw: unknown, clean: Clean): InspectedGroup | null {
  const selector = isFields(raw) ? textOf(raw['selector']) : null;
  if (selector === null || !isFields(raw)) return null;
  return {
    selector: clean(selector.slice(0, MAX_TEXT_LENGTH)),
    count: countOf(raw['count']),
    samples: listOf(raw['samples'], MAX_SAMPLES).map((sample) =>
      clean((textOf(sample) ?? '').slice(0, MAX_TEXT_LENGTH)),
    ),
    matches: countOf(raw['matches']),
  };
}

function presentOnly<T>(items: readonly (T | null)[]): T[] {
  return items.filter((item): item is T => item !== null);
}

/** `null` when the line is not the reading this server asked the script for. */
function readPage(
  json: string,
  step: number,
  redactor: ValueRedactor,
): PageInspection | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isFields(raw)) return null;
  const url = textOf(raw['url']);
  const snapshot = textOf(raw['snapshot']);
  if (url === null || snapshot === null) return null;
  const clean: Clean = (text) => sanitize(cleanLogText(text, redactor));
  return {
    isReached: true,
    step,
    url: reduceUrl(sanitize(cleanLogUrl(url, redactor))),
    isScoped: raw['isScoped'] === true,
    snapshot: clean(snapshot.slice(0, MAX_SNAPSHOT_LENGTH)),
    candidates: presentOnly(
      listOf(raw['candidates'], MAX_CANDIDATES).map((item) =>
        elementOf(item, clean),
      ),
    ),
    groups: presentOnly(
      listOf(raw['groups'], MAX_GROUPS).map((item) => groupOf(item, clean)),
    ),
  };
}

function reasonOf(
  progress: ReplayProgress,
  step: number,
  hasError: boolean,
): NotReachedReason {
  if (progress.status === 'cancelled') return 'cancelled';
  if (progress.steps[step]?.status === 'skipped') return 'skipped';
  return hasError ? 'failed' : 'never-ran';
}

/** Why there is no page: the run log's own summary tells it, already redacted. */
function notReached(
  progress: ReplayProgress,
  context: InspectContext,
  wasUnreadable: boolean,
): PageInspection {
  const { recording, inputs, stopBefore } = context;
  const log = buildRunLog({
    ...toFinishedRun(progress, { recording, timing: RECORDED_TIMING, inputs }),
    startedAt: EPOCH,
    durationMs: 0,
  });
  const summary = summarizeRunLog(log);
  const hasError = wasUnreadable || summary?.errorMessage != null;
  const reason = reasonOf(progress, stopBefore, hasError);
  return {
    isReached: false,
    step: stopBefore,
    reason,
    message: summary?.errorMessage ?? MESSAGES[reason],
    failedStep: summary?.failedStep ?? null,
  };
}

/** Turns a finished inspection run into what the client is shown. */
export function inspectionOutcome(
  progress: ReplayProgress,
  context: InspectContext,
): PageInspection {
  const { inspection } = progress;
  const page =
    inspection === null
      ? null
      : readPage(inspection, context.stopBefore, cleaner(context));
  return page ?? notReached(progress, context, inspection !== null);
}
