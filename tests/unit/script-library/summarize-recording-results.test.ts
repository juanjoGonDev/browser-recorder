import { describe, expect, it } from 'vitest';

import { summarizeRecording } from '../../../src/script-library/domain/summarize-recording.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';
import { assertStep, extractStep } from '../../support/result-steps.ts';

describe('src/script-library/domain/summarize-recording.ts results', () => {
  it('lists declared results with their kind and type', () => {
    const recording = {
      ...BASIC_RECORDING,
      events: [
        ...BASIC_RECORDING.events,
        extractStep(900, { name: 'price', type: 'string' }),
        assertStep(901),
      ],
    };
    expect(summarizeRecording(recording).results).toEqual([
      { name: 'price', kind: 'extract', type: 'string' },
      { name: 'isAvailable', kind: 'assert', type: 'boolean' },
    ]);
  });

  it('leaves the summary unchanged without results', () => {
    expect(summarizeRecording(BASIC_RECORDING)).not.toHaveProperty('results');
  });
});
