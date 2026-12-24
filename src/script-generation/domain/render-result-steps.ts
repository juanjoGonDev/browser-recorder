import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import { jsBoolean, jsJson, jsNumber, jsString } from './js-literal.ts';
import { renderPredicate } from './render-condition.ts';
import { pageVariable, renderTarget } from './render-target.ts';
import type { BlockTools } from './render-workflow-steps.ts';

type AssertStep = Extract<RecordingEvent, { kind: 'assert' }>;
type ExtractStep = Extract<RecordingEvent, { kind: 'extract' }>;

const BOOLEAN_TYPE = 'boolean';

export function hasResults(flat: readonly RecordingEvent[]): boolean {
  return flat.some((step) => step.kind === 'assert' || step.kind === 'extract');
}

/** The targets a fill flagged sensitive, as the script renders them. */
export function sensitiveTargets(
  flat: readonly RecordingEvent[],
): ReadonlySet<string> {
  return new Set(
    flat.flatMap((step) =>
      step.kind === 'fill' && step.isSensitive
        ? [renderTarget(step.pageId, step.target)]
        : [],
    ),
  );
}

export function declaredResultsOf(
  all: readonly RecordingEvent[],
): readonly unknown[] {
  return all.flatMap((step, index) => {
    if (step.kind === 'assert') {
      return [
        { name: step.name, kind: 'assert', step: index, type: BOOLEAN_TYPE },
      ];
    }
    if (step.kind !== 'extract') return [];
    return [{ name: step.name, kind: 'extract', step: index, type: step.type }];
  });
}

export function renderAssertBlock(
  event: AssertStep,
  index: number,
  tools: BlockTools,
): string[] {
  const page = pageVariable(event.pageId);
  const spec = `{ name: ${jsString(event.name)}, page: ${page}, windowMs: ${jsNumber(event.condition.windowMs)}, onFalse: ${jsString(event.onFalse)} }`;
  const predicate = renderPredicate(event.condition.predicate, {
    page,
    item: null,
  });
  return [
    `await ${tools.wait(event, index)}; rt.mark(${jsNumber(index)});`,
    `await rt.assert(${spec}, async (probe) => ${predicate});`,
  ];
}

export function renderExtractBlock(
  event: ExtractStep,
  index: number,
  context: {
    readonly tools: BlockTools;
    readonly sensitive: ReadonlySet<string>;
  },
): string[] {
  const page = pageVariable(event.pageId);
  const target = renderTarget(page, event.target);
  const isSensitiveField = context.sensitive.has(target);
  const spec = [
    `name: ${jsString(event.name)}`,
    `page: ${page}`,
    `windowMs: ${jsNumber(event.windowMs)}`,
    `source: ${jsJson(event.source)}`,
    `multiple: ${jsJson(event.multiple)}`,
    `transforms: ${jsJson(event.transforms)}`,
    `isRequired: ${jsBoolean(event.isRequired, 'isRequired')}`,
    `isSensitiveField: ${jsBoolean(isSensitiveField, 'isSensitiveField')}`,
  ].join(', ');
  return [
    `await ${context.tools.wait(event, index)}; rt.mark(${jsNumber(index)});`,
    `await rt.extract({ ${spec} }, ${target});`,
  ];
}
