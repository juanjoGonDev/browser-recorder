import { describe, expect, it } from 'vitest';

import { targetProblem } from '../../../src/script-library/domain/strict-targets.ts';

const LABEL = { kind: 'label', text: 'Email' };
const target = (over: object = {}, locator: unknown = LABEL) => ({
  locator,
  nth: null,
  framePath: [],
  description: 'Email',
  ...over,
});

describe('src/script-library/domain/strict-targets.ts', () => {
  it('accepts a target of every locator kind', () => {
    const locators = [
      { kind: 'test-id', testId: 'x' },
      { kind: 'role', role: 'button', name: 'Save' },
      { kind: 'placeholder', text: 'p' },
      { kind: 'text', text: 't' },
      { kind: 'css', selector: 'a > b' },
      LABEL,
    ];
    for (const locator of locators) {
      expect(targetProblem(target({}, locator), 't')).toBeNull();
    }
  });

  it.each([
    [target({ extra: 1 }), 't.extra', /not a known field of a target/u],
    [target({ nth: -1 }), 't.nth', /whole number/u],
    [target({ nth: 1.5 }), 't.nth', /whole number/u],
    [target({ framePath: [1] }), 't.framePath', /selectors/u],
    [target({ description: 3 }), 't.description', /text/u],
    [target({}, { kind: 'label', text: '' }), 't.locator.text', /non-empty/u],
    [target({}, { kind: 'xpath', text: 'a' }), 't.locator.kind', /one of/u],
    [
      target({}, { kind: 'css', selector: 'a', text: 'b' }),
      't.locator.text',
      /css locator/u,
    ],
    [
      target({}, { kind: 'role', role: 'button' }),
      't.locator.name',
      /required/u,
    ],
    [target({}, 'a'), 't.locator', /object/u],
    ['a', 't', /object/u],
  ])('refuses %j at %s', (value, path, message) => {
    const found = targetProblem(value, 't');
    expect(found?.path).toBe(path);
    expect(found?.message).toMatch(message);
  });

  it('refuses a target without its framePath', () => {
    const rest = Object.fromEntries(
      Object.entries(target()).filter(([name]) => name !== 'framePath'),
    );
    expect(targetProblem(rest, 't')).toStrictEqual({
      path: 't.framePath',
      message: 'is required',
    });
  });
});
