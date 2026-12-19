import type { DayValue } from '../../shared/domain/condition.ts';
import type { InputDeclaration } from '../../shared/domain/recording-inputs.ts';
import type { ObjectSchema } from './tool-definition.ts';

type Schema = Readonly<Record<string, unknown>>;

const DAY_GRAMMAR = 'A day yyyy-MM-dd, today, +N or -N.';
const DAY_PATTERN = '^(\\d{4}-\\d{2}-\\d{2}|today|[+-]\\d{1,4})$';

/** A day as a client writes it: `yyyy-MM-dd`, `today`, `+N` or `-N`. */
function dayText(day: DayValue): string {
  if (day.kind === 'absolute') return day.date;
  if (day.days === 0) return 'today';
  return day.days > 0 ? `+${String(day.days)}` : String(day.days);
}

/** Only the keys that hold a value: JSON Schema has no `undefined`. */
function defined(schema: Schema): Schema {
  return Object.fromEntries(
    Object.entries(schema).filter(([, value]) => value !== undefined),
  );
}

function describedDay(input: InputDeclaration): string {
  const description = input.description ?? '';
  return description === '' ? DAY_GRAMMAR : `${description} ${DAY_GRAMMAR}`;
}

function propertyOf(input: InputDeclaration): Schema {
  switch (input.type) {
    case 'string':
      return defined({
        type: 'string',
        description: input.description,
        enum: input.options,
        minLength: input.minLength,
        maxLength: input.maxLength,
        default: input.default,
        writeOnly: input.isSensitive === true ? true : undefined,
      });
    case 'number':
      return defined({
        type: input.isInteger === true ? 'integer' : 'number',
        description: input.description,
        minimum: input.min,
        maximum: input.max,
        default: input.default,
      });
    case 'boolean':
      return defined({
        type: 'boolean',
        description: input.description,
        default: input.default,
      });
    case 'date':
      return {
        type: 'string',
        description: describedDay(input),
        pattern: DAY_PATTERN,
        ...(input.default === undefined
          ? {}
          : { default: dayText(input.default) }),
      };
  }
}

/**
 * A JSON Schema of what `replay_recording` accepts as `inputs`. Values are
 * checked by the resolver, which knows today's date; this is for the client.
 */
export function inputSchemaOf(
  declarations: readonly InputDeclaration[],
): ObjectSchema {
  const required = declarations
    .filter((input) => input.isRequired)
    .map((input) => input.name);
  return {
    type: 'object',
    additionalProperties: false,
    properties: Object.fromEntries(
      declarations.map((input) => [input.name, propertyOf(input)]),
    ),
    ...(required.length === 0 ? {} : { required }),
  };
}

/**
 * The declarations as a client may read them. A sensitive input is required
 * and has no default or options; this keeps it so if a file says otherwise.
 */
export function inputViewsOf(
  declarations: readonly InputDeclaration[],
): readonly InputDeclaration[] {
  return declarations.map((input) => {
    if (input.type !== 'string' || input.isSensitive !== true) return input;
    return Object.fromEntries(
      Object.entries(input).filter(
        ([key]) => key !== 'default' && key !== 'options',
      ),
    ) as unknown as InputDeclaration;
  });
}
