export type Schema = Readonly<Record<string, unknown>>;

export function ref(name: string): Schema {
  return { $ref: `#/$defs/${name}` };
}

export function object(
  properties: Schema,
  required: readonly string[],
): Schema {
  return { type: 'object', properties, required };
}

export function tagged(kind: string, properties: Schema = {}): Schema {
  return object({ kind: { const: kind }, ...properties }, [
    'kind',
    ...Object.keys(properties),
  ]);
}

export function nullable(schema: Schema): Schema {
  return { anyOf: [schema, { type: 'null' }] };
}

export const TEXT = { type: 'string' };
export const NUMBER = { type: 'number' };
export const INTEGER = { type: 'integer' };
export const BOOLEAN = { type: 'boolean' };
export const TEXT_LIST = { type: 'array', items: TEXT };
export const COMPARISON = { enum: ['<', '<=', '=', '>=', '>'] };
export const MODIFIERS = {
  type: 'array',
  items: { enum: ['Alt', 'Control', 'Meta', 'Shift'] },
};
