import { describe, expect, it } from 'vitest';

import { DEFINITIONS } from '../../../src/mcp-server/domain/step-schemas.ts';
import { DATE_FORMATS } from '../../../src/shared/domain/condition.ts';
import { STEP_KINDS } from '../../support/step-kinds.ts';

describe('src/mcp-server/domain/step-schemas.ts', () => {
  it('describes every kind of step the recording model has', () => {
    const text = JSON.stringify(DEFINITIONS);

    for (const kind of STEP_KINDS) {
      expect(text, kind).toContain(`"const":"${kind}"`);
    }
  });

  it('describes the predicates, the checks and every date format', () => {
    const text = JSON.stringify(DEFINITIONS);

    for (const name of ['Predicate', 'CandidateCheck', 'Condition']) {
      expect(DEFINITIONS).toHaveProperty(name);
    }
    for (const format of DATE_FORMATS) {
      expect(text, format).toContain(`"${format}"`);
    }
  });

  it('describes retryWhen as an optional condition on repeat steps', () => {
    const steps = DEFINITIONS['Step'] as {
      readonly oneOf: readonly {
        readonly properties: {
          readonly kind: { readonly const: string };
          readonly retryWhen?: unknown;
        };
        readonly required: readonly string[];
      }[];
    };
    const repeat = steps.oneOf.find(
      (step) => step.properties.kind.const === 'repeat',
    );

    expect(repeat?.properties.retryWhen).toStrictEqual({
      $ref: '#/$defs/Condition',
    });
    expect(repeat?.required).not.toContain('retryWhen');
  });

  it('only refers to definitions it holds', () => {
    const refs = [
      ...JSON.stringify(DEFINITIONS).matchAll(/"\$ref":"#\/\$defs\/(\w+)"/gu),
    ].map((match) => match[1]);

    expect(refs.length).toBeGreaterThan(0);
    for (const name of refs) expect(DEFINITIONS, name).toHaveProperty(name);
  });

  it('describes the ordinal, default value and optional answer of a dialog', () => {
    const dialog = JSON.stringify(
      Object.values(DEFINITIONS).find((schema) =>
        JSON.stringify(schema).includes('"const":"dialog"'),
      ),
    );

    expect(dialog).toContain('"ordinal"');
    expect(dialog).toContain('"defaultValue"');
    expect(dialog).toContain('"accept","dismiss",null');
  });

  it('keeps the masked placeholder with its preview', () => {
    expect(DEFINITIONS['Masked']).toMatchObject({
      properties: { masked: { type: 'string' }, preview: { type: 'string' } },
      required: ['masked'],
    });
  });
});
