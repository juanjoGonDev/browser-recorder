import { describe, expect, it } from 'vitest';

import { parseToolArguments } from '../../../src/mcp-server/domain/tool-arguments.ts';

function parse(fields: unknown) {
  return parseToolArguments('inspect_page', fields);
}

describe('src/mcp-server/domain/tool-arguments.ts for inspect_page', () => {
  it('defaults to the recorded timing, no inputs and no scope', () => {
    expect(parse({ recording: ' login ', stopBefore: 4 })).toStrictEqual({
      kind: 'valid',
      args: {
        tool: 'inspect_page',
        recording: 'login',
        stopBefore: 4,
        timing: 'recorded',
        inputs: {},
        scope: null,
      },
    });
  });

  it('reads the timing, the inputs and a scope given as data', () => {
    const scope = { kind: 'css', selector: '.calendar' };

    expect(
      parse({
        recording: 'a',
        stopBefore: 0,
        timing: 'human',
        inputs: { people: 2 },
        scope,
      }),
    ).toMatchObject({
      args: { timing: 'human', inputs: { people: 2 }, scope },
    });
  });

  it.each([
    [{ kind: 'test-id', testId: 'slots' }],
    [{ kind: 'role', role: 'group', name: 'Free slots' }],
    [{ kind: 'label', text: 'Email' }],
    [{ kind: 'placeholder', text: 'Email' }],
    [{ kind: 'text', text: 'Free slots' }],
  ])('accepts the locator %j as a scope', (scope) => {
    expect(parse({ recording: 'a', stopBefore: 1, scope })).toMatchObject({
      kind: 'valid',
      args: { scope },
    });
  });

  it.each([
    ['a missing step', { recording: 'a' }],
    ['a negative step', { recording: 'a', stopBefore: -1 }],
    ['a fractional step', { recording: 'a', stopBefore: 1.5 }],
    ['a step given as text', { recording: 'a', stopBefore: '2' }],
    ['an absurd step', { recording: 'a', stopBefore: 10_000_000 }],
    ['a headless flag', { recording: 'a', stopBefore: 1, headless: true }],
    [
      'a scope that is code',
      { recording: 'a', stopBefore: 1, scope: 'page.locator("a")' },
    ],
    [
      'a scope of an unknown kind',
      {
        recording: 'a',
        stopBefore: 1,
        scope: { kind: 'xpath', selector: '//a' },
      },
    ],
    [
      'a scope with an extra field',
      {
        recording: 'a',
        stopBefore: 1,
        scope: { kind: 'css', selector: 'a', code: 'x' },
      },
    ],
    [
      'a scope with an empty text',
      { recording: 'a', stopBefore: 1, scope: { kind: 'css', selector: '' } },
    ],
    ['inputs that are a list', { recording: 'a', stopBefore: 1, inputs: [] }],
  ])('refuses %s', (_name, fields) => {
    expect(parse(fields)).toMatchObject({ kind: 'invalid' });
  });
});
