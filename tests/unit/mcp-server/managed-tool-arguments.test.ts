import { describe, expect, it } from 'vitest';

import { parseToolArguments } from '../../../src/mcp-server/domain/tool-arguments.ts';

describe('src/mcp-server/domain/tool-arguments.ts managed replay arguments', () => {
  it('defaults to 15 repeat bodies and a 60-second minimum interval', () => {
    expect(
      parseToolArguments('start_managed_replay', {
        recording: ' Cita Huella auto ',
      }),
    ).toEqual({
      kind: 'valid',
      args: {
        tool: 'start_managed_replay',
        recording: 'Cita Huella auto',
        maxRepeatBodies: 15,
        minimumIntervalMs: 60_000,
        inputs: {},
      },
    });
  });

  it('rejects repeat budgets and intervals outside the safe bounds', () => {
    for (const [field, value] of [
      ['maxRepeatBodies', 0],
      ['maxRepeatBodies', 16],
      ['maxRepeatBodies', 1.5],
      ['minimumIntervalMs', 59_999],
      ['minimumIntervalMs', 86_400_001],
    ]) {
      expect(
        parseToolArguments('start_managed_replay', {
          recording: 'auto',
          [field as string]: value,
        }).kind,
      ).toBe('invalid');
    }
  });

  it('rejects an attempt to hide the managed browser', () => {
    expect(
      parseToolArguments('start_managed_replay', {
        recording: 'auto',
        headless: true,
      }),
    ).toMatchObject({ kind: 'invalid' });
  });

  it('trims and bounds managed session identifiers', () => {
    expect(
      parseToolArguments('get_managed_replay_status', {
        sessionId: ' session-123 ',
      }),
    ).toEqual({
      kind: 'valid',
      args: { tool: 'get_managed_replay_status', sessionId: 'session-123' },
    });
    expect(
      parseToolArguments('cancel_managed_replay', {
        sessionId: 'x'.repeat(129),
      }).kind,
    ).toBe('invalid');
  });
});
