import { describe, expect, it } from 'vitest';

import { inputEnvironment } from '../../../src/replay/domain/input-environment.ts';

const INPUTS = {
  values: { from: '2027-01-15', people: 2, book: true },
  today: '2027-01-14',
};

describe('src/replay/domain/input-environment.ts', () => {
  it('hands the values as JSON and pins the day they were resolved on', () => {
    expect(inputEnvironment(INPUTS, {})).toEqual({
      BROWSER_RECORDER_INPUTS: '{"from":"2027-01-15","people":2,"book":true}',
      BROWSER_RECORDER_TODAY: '2027-01-14',
    });
  });

  it('keeps a day the parent pinned, which the values were read against', () => {
    expect(
      inputEnvironment(INPUTS, { BROWSER_RECORDER_TODAY: '2030-06-01' }),
    ).toEqual({
      BROWSER_RECORDER_INPUTS: '{"from":"2027-01-15","people":2,"book":true}',
    });
  });

  it('always sets the values, so a shell value never reaches the script', () => {
    expect(
      inputEnvironment(undefined, { BROWSER_RECORDER_INPUTS: '{"pin":"1"}' }),
    ).toEqual({ BROWSER_RECORDER_INPUTS: '{}' });
  });
});
