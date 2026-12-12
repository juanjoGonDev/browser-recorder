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

  it('only refers to definitions it holds', () => {
    const refs = [
      ...JSON.stringify(DEFINITIONS).matchAll(/"\$ref":"#\/\$defs\/(\w+)"/gu),
    ].map((match) => match[1]);

    expect(refs.length).toBeGreaterThan(0);
    for (const name of refs) expect(DEFINITIONS, name).toHaveProperty(name);
  });

  it('keeps the masked placeholder with its preview', () => {
    expect(DEFINITIONS['Masked']).toMatchObject({
      properties: { masked: { type: 'string' }, preview: { type: 'string' } },
      required: ['masked'],
    });
  });
});
