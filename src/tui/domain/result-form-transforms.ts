import { MAX_TRANSFORMS } from '../../shared/domain/result-step.ts';
import type { DATE_FORMATS } from '../../shared/domain/condition.ts';
import type { Transform } from '../../shared/domain/result-step.ts';
import type { ValuesForm } from './values-form-types.ts';

type Values = ValuesForm['values'];

export const NONE = 'none';
export const SLOTS = Array.from(
  { length: MAX_TRANSFORMS },
  (_, at) => `transform${String(at + 1)}`,
);

export const LOCALES: Readonly<Record<string, readonly [string, string]>> = {
  '1.234,56': [',', '.'],
  '1,234.56': ['.', ','],
  '1 234,56': [',', ' '],
  "1'234.56": ['.', "'"],
  '1234.56': ['.', ''],
  '1234,56': [',', ''],
  '1 234.56': ['.', ' '],
  "1'234,56": [',', "'"],
};
export function chosenKinds(values: Values): string[] {
  return SLOTS.map((slot) => values[slot] ?? NONE).filter(
    (kind) => kind !== NONE,
  );
}

function localeOf(values: Values) {
  const [decimal, group] = LOCALES[values['locale'] ?? ''] ?? [',', '.'];
  return { decimal, group } as Pick<
    Extract<Transform, { kind: 'number' }>,
    'decimal' | 'group'
  >;
}

type Builder = (values: Values, kept: Transform | undefined) => Transform;

const BUILDERS: Partial<Record<Transform['kind'], Builder>> = {
  match: (values) => ({
    kind: 'match',
    pattern: values['pattern'] ?? '',
    group: Number(values['group']),
  }),
  number: (values) => ({ kind: 'number', ...localeOf(values) }),
  money: (values, kept) => {
    const currency = (values['currency'] ?? '').trim();
    const symbols = kept?.kind === 'money' ? kept.symbols : undefined;
    return {
      kind: 'money',
      ...localeOf(values),
      ...(currency === '' ? {} : { currency }),
      ...(symbols === undefined ? {} : { symbols }),
    };
  },
  date: (values, kept) => {
    const format = values['format'] as (typeof DATE_FORMATS)[number];
    const isKept = kept?.kind === 'date' && kept.formats[0] === format;
    return { kind: 'date', formats: isKept ? kept.formats : [format] };
  },
};

export function transformsOf(
  values: Values,
  previous: readonly Transform[],
): Transform[] {
  const chosen = chosenKinds(values) as Transform['kind'][];
  return chosen.map((kind, at) => {
    const nth = chosen.slice(0, at).filter((each) => each === kind).length;
    const kept = previous.filter((each) => each.kind === kind)[nth];
    if (nth > 0 && kept !== undefined) return kept;
    return BUILDERS[kind]?.(values, kept) ?? ({ kind } as Transform);
  });
}
