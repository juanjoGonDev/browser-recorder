import { describe, expect, it } from 'vitest';

import { parseToolArguments } from '../../../src/mcp-server/domain/tool-arguments.ts';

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
