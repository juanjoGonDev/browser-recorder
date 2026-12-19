import type {
  InputDeclaration,
  StringInput,
} from '../../shared/domain/recording-inputs.ts';
import { dayText } from './day-text.ts';

/** The default of an input as it is typed; empty when it has none. */
export function defaultText(input: InputDeclaration): string {
  if (input.default === undefined) return '';
  if (input.type === 'date') return dayText(input.default);
  return String(input.default);
}

function stringFacts(input: StringInput): string[] {
  return [
    ...(input.isSensitive === true ? ['sensitive'] : []),
    ...(input.minLength === undefined
      ? []
      : [`min ${String(input.minLength)} chars`]),
    ...(input.maxLength === undefined
      ? []
      : [`max ${String(input.maxLength)} chars`]),
    ...(input.options === undefined
      ? []
      : [`one of ${input.options.join(', ')}`]),
  ];
}

function boundFacts(input: InputDeclaration): string[] {
  if (input.type === 'string') return stringFacts(input);
  if (input.type === 'boolean') return [];
  if (input.type === 'date') {
    return [
      ...(input.min === undefined ? [] : [`min ${dayText(input.min)}`]),
      ...(input.max === undefined ? [] : [`max ${dayText(input.max)}`]),
    ];
  }
  return [
    ...(input.min === undefined ? [] : [`min ${String(input.min)}`]),
    ...(input.max === undefined ? [] : [`max ${String(input.max)}`]),
    ...(input.isInteger === true ? ['whole'] : []),
  ];
}

/** What an input asks for and bounds, one short fact each. */
export function inputFacts(input: InputDeclaration): string[] {
  const text = defaultText(input);
  const lead =
    input.isRequired && text === ''
      ? ['required']
      : text === ''
        ? []
        : [`default ${text}`];
  return [...lead, ...boundFacts(input)];
}

/** One line: name, type and facts. */
export function inputSummary(input: InputDeclaration): string {
  const facts = inputFacts(input).join(' · ');
  return `${input.name}  ${input.type}${facts === '' ? '' : `  ${facts}`}`;
}
