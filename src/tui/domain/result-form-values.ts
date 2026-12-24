import type { Transform } from '../../shared/domain/result-step.ts';
import { formatSeconds } from './editor-input.ts';
import { locatorTexts } from './pick-form.ts';
import { BLANK, LOCALES, SLOTS, type ResultStep } from './result-form.ts';
import type { ValuesForm } from './values-form-types.ts';
import { startForm } from './values-form.ts';

type Values = ValuesForm['values'];

export function blankResultForm(): ValuesForm {
  return startForm(BLANK);
}

function localeName(decimal: string, group: string): string {
  const found = Object.entries(LOCALES).find(
    ([, marks]) => marks[0] === decimal && marks[1] === group,
  );
  return found?.[0] ?? '1.234,56';
}

function transformValues(transforms: readonly Transform[]): Values {
  return transforms.reduce<Record<string, string>>((values, each, at) => {
    values[SLOTS[at] ?? ''] = each.kind;
    if (each.kind === 'match') {
      values['pattern'] = each.pattern;
      values['group'] = String(each.group);
    }
    if (each.kind === 'number' || each.kind === 'money') {
      values['locale'] = localeName(each.decimal, each.group);
    }
    if (each.kind === 'money') values['currency'] = each.currency ?? '';
    if (each.kind === 'date') values['format'] = each.formats[0] ?? 'iso';
    return values;
  }, {});
}

function assertValues(step: Extract<ResultStep, { kind: 'assert' }>): Values {
  const { predicate, windowMs } = step.condition;
  const shown =
    predicate.kind === 'element'
      ? {
          ...locatorTexts(predicate.target.locator),
          state: predicate.state,
        }
      : { state: '' };
  return { ...shown, onFalse: step.onFalse, window: formatSeconds(windowMs) };
}

function extractValues(step: Extract<ResultStep, { kind: 'extract' }>): Values {
  const { source, multiple } = step;
  return {
    ...locatorTexts(step.target.locator),
    source: source.kind,
    attribute: source.kind === 'attribute' ? source.name : '',
    multiple: multiple === null ? 'no' : 'yes',
    maxItems: String(multiple?.maxItems ?? BLANK['maxItems']),
    required: step.isRequired ? 'yes' : 'no',
    window: formatSeconds(step.windowMs),
    ...transformValues(step.transforms),
  };
}

export function resultFormOf(step: ResultStep): ValuesForm {
  const own = step.kind === 'assert' ? assertValues(step) : extractValues(step);
  return startForm({ ...BLANK, kind: step.kind, name: step.name, ...own });
}
