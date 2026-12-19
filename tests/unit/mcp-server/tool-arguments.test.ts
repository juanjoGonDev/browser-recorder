import { describe, expect, it } from 'vitest';

import { parseToolArguments } from '../../../src/mcp-server/domain/tool-arguments.ts';

describe('src/mcp-server/domain/tool-arguments.ts', () => {
  it('takes no arguments for the listing, missing or empty', () => {
    expect(parseToolArguments('list_recordings', undefined)).toStrictEqual({
      kind: 'valid',
      args: { tool: 'list_recordings' },
    });
    expect(parseToolArguments('list_recordings', {})).toStrictEqual({
      kind: 'valid',
      args: { tool: 'list_recordings' },
    });
  });

  it('reads the recording a description or a last run is about', () => {
    expect(
      parseToolArguments('describe_recording', { recording: '  Login ' }),
    ).toStrictEqual({
      kind: 'valid',
      args: { tool: 'describe_recording', recording: 'Login' },
    });
    expect(
      parseToolArguments('get_last_run', { recording: 'login' }),
    ).toStrictEqual({
      kind: 'valid',
      args: { tool: 'get_last_run', recording: 'login' },
    });
  });

  it('reads the recording of a view and takes nothing for the guide', () => {
    expect(
      parseToolArguments('get_recording', { recording: ' login ' }),
    ).toStrictEqual({
      kind: 'valid',
      args: { tool: 'get_recording', recording: 'login' },
    });
    expect(parseToolArguments('get_editing_guide', {})).toStrictEqual({
      kind: 'valid',
      args: { tool: 'get_editing_guide' },
    });
    expect(
      parseToolArguments('get_editing_guide', { recording: 'a' }),
    ).toMatchObject({ kind: 'invalid' });
  });

  it('defaults a replay to a visible browser and the recorded timing', () => {
    expect(
      parseToolArguments('replay_recording', { recording: 'login' }),
    ).toStrictEqual({
      kind: 'valid',
      args: {
        tool: 'replay_recording',
        recording: 'login',
        isHeadless: false,
        timing: 'recorded',
        inputs: {},
      },
    });
  });

  it('reads the inputs of a replay as they come, for the resolver to check', () => {
    const inputs = { from: '2027-02-01', people: 2, pin: 'x', wants: true };

    expect(
      parseToolArguments('replay_recording', { recording: 'a', inputs }),
    ).toMatchObject({ kind: 'valid', args: { inputs } });
  });

  it('refuses inputs that are not an object', () => {
    for (const inputs of ['from=1', [1], null, 7]) {
      expect(
        parseToolArguments('replay_recording', { recording: 'a', inputs }),
      ).toStrictEqual({
        kind: 'invalid',
        message: '"inputs" must be an object of input names and values.',
      });
    }
  });

  it('reads the replay options when given', () => {
    expect(
      parseToolArguments('replay_recording', {
        recording: 'login',
        headless: true,
        timing: 'human',
      }),
    ).toMatchObject({ args: { isHeadless: true, timing: 'human' } });
  });

  it('refuses a missing, empty or overlong recording', () => {
    for (const recording of [undefined, '   ', 7, 'x'.repeat(201)]) {
      expect(
        parseToolArguments('describe_recording', { recording }),
      ).toMatchObject({ kind: 'invalid' });
    }
  });

  it('refuses arguments that are not an object, unknown names and bad options', () => {
    expect(parseToolArguments('list_recordings', [1])).toStrictEqual({
      kind: 'invalid',
      message: 'The arguments must be an object.',
    });
    expect(
      parseToolArguments('list_recordings', { script: 'alert(1)' }),
    ).toStrictEqual({ kind: 'invalid', message: 'Unknown argument "script".' });
    expect(
      parseToolArguments('replay_recording', {
        recording: 'a',
        headless: 'yes',
      }),
    ).toStrictEqual({
      kind: 'invalid',
      message: '"headless" must be true or false.',
    });
    expect(
      parseToolArguments('replay_recording', {
        recording: 'a',
        timing: 'fast',
      }),
    ).toStrictEqual({
      kind: 'invalid',
      message: '"timing" must be "recorded" or "human".',
    });
  });
});

const STEP = { kind: 'reload', offsetMs: 0, pageId: 'page1' };
const base = {
  recording: ' book-dentist ',
  revision: '9f2c4e1a7b3d5e60',
  events: [STEP],
  inputs: [],
};

describe('src/mcp-server/domain/tool-arguments.ts for the edit tools', () => {
  it('reads a validation as sent, with the recording trimmed', () => {
    expect(parseToolArguments('validate_recording', base)).toStrictEqual({
      kind: 'valid',
      args: {
        tool: 'validate_recording',
        recording: 'book-dentist',
        revision: '9f2c4e1a7b3d5e60',
        events: [STEP],
        inputs: [],
      },
    });
  });

  it('reads an update with its note, and an empty note when none is sent', () => {
    expect(
      parseToolArguments('update_recording', { ...base, note: 'adapt' }),
    ).toMatchObject({ args: { tool: 'update_recording', note: 'adapt' } });
    expect(parseToolArguments('update_recording', base)).toMatchObject({
      args: { note: '' },
    });
  });

  it('reads an undo as just a recording', () => {
    expect(
      parseToolArguments('undo_last_change', { recording: 'a' }),
    ).toStrictEqual({
      kind: 'valid',
      args: { tool: 'undo_last_change', recording: 'a' },
    });
  });

  it.each([
    ['no revision', { ...base, revision: undefined }, /revision/u],
    ['an empty revision', { ...base, revision: ' ' }, /revision/u],
    ['events that are not a list', { ...base, events: {} }, /events/u],
    ['no events', { ...base, events: undefined }, /events/u],
    ['inputs that are not a list', { ...base, inputs: 'x' }, /inputs/u],
    ['no inputs', { ...base, inputs: undefined }, /inputs/u],
    ['a note that is not text', { ...base, note: 3 }, /note/u],
    ['a note over 200 characters', { ...base, note: 'x'.repeat(201) }, /note/u],
    ['an unknown argument', { ...base, force: true }, /force/u],
  ])('refuses %s', (_name, fields, message) => {
    const parsed = parseToolArguments('update_recording', fields);

    expect(parsed.kind).toBe('invalid');
    expect((parsed as { message: string }).message).toMatch(message);
  });

  it('refuses a note on a validation, which writes nothing to keep', () => {
    expect(
      parseToolArguments('validate_recording', { ...base, note: 'x' }).kind,
    ).toBe('invalid');
  });

  it('refuses more than 2000 steps, counting steps inside branches', () => {
    const inner = Array.from({ length: 1000 }, () => STEP);
    const branches = [
      { ...STEP, kind: 'if', then: inner, else: inner },
      { ...STEP, kind: 'repeat', body: [STEP] },
    ];

    const parsed = parseToolArguments('validate_recording', {
      ...base,
      events: branches,
    });

    expect(parsed).toMatchObject({ kind: 'invalid' });
    expect((parsed as { message: string }).message).toMatch(/2000 steps/u);
  });

  it('refuses a payload over 900 KiB', () => {
    const big = { ...STEP, note: 'x'.repeat(900 * 1024) };

    const parsed = parseToolArguments('validate_recording', {
      ...base,
      events: [big],
    });

    expect((parsed as { message: string }).message).toMatch(/900 KiB/u);
  });
});
