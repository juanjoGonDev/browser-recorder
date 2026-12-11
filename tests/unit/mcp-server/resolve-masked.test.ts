import { describe, expect, it } from 'vitest';

import { resolveMasked } from '../../../src/mcp-server/domain/resolve-masked.ts';
import {
  fillOf,
  loginRecording,
  SECRET,
} from '../../support/secret-recording.ts';

const base = loginRecording();
const [visit, user, password, show, other, search] = base.events;
const PASSWORD = { masked: '2/value' };
const URL_PLACEHOLDER = { masked: '0/url', preview: 'https://bank.test/login' };
const ECHO = { masked: '3/target/description' };

const resolve = (events: unknown, inputs?: unknown) =>
  resolveMasked(base, { events, inputs });

const sensitiveFill = (value: unknown) => ({
  ...fillOf('Password', 'x', { isSensitive: true }),
  value,
});
const fillWithPlaceholder = sensitiveFill(PASSWORD);
const maskedVisit = { ...visit, url: URL_PLACEHOLDER };
const maskedShow = {
  ...show,
  target: { ...(show as { target: object }).target, description: ECHO },
};
const keepEverything = [
  maskedVisit,
  user,
  fillWithPlaceholder,
  maskedShow,
  other,
  search,
];

describe('src/mcp-server/domain/resolve-masked.ts', () => {
  it('writes every stored value back where its placeholder stood', () => {
    const result = resolve(keepEverything);

    expect(result.problems).toStrictEqual([]);
    expect(result.warnings).toStrictEqual([]);
    expect(result.events).toStrictEqual([
      visit,
      user,
      password,
      show,
      other,
      search,
    ]);
  });

  it('keeps the password through a move to another position on the same site', () => {
    const events = [
      maskedVisit,
      fillWithPlaceholder,
      user,
      maskedShow,
      other,
      search,
    ];

    const result = resolve(events);

    expect(result.problems).toStrictEqual([]);
    expect((result.events as { value?: string }[])[1]?.value).toBe(SECRET);
  });

  it('refuses the password in a fill after a goto to another origin', () => {
    const events = [maskedVisit, other, fillWithPlaceholder];

    const result = resolve(events);

    expect(result.problems).toStrictEqual([
      {
        path: 'events[2].value',
        message:
          'a masked value can only be typed on the site it was recorded on',
      },
    ]);
  });

  it('refuses the password in a fill that is not sensitive', () => {
    const plain = { ...fillWithPlaceholder, isSensitive: false };

    expect(resolve([maskedVisit, plain]).problems).toStrictEqual([
      {
        path: 'events[1].value',
        message: 'a masked typed value must stay in a sensitive fill',
      },
    ]);
  });

  it('refuses a placeholder of one kind in a field of another', () => {
    const urlInFill = { ...fillWithPlaceholder, value: URL_PLACEHOLDER };
    const passwordInUrl = { ...visit, url: PASSWORD };

    expect(resolve([maskedVisit, urlInFill]).problems[0]?.path).toBe(
      'events[1].value',
    );
    expect(resolve([passwordInUrl]).problems[0]?.path).toBe('events[0].url');
  });

  it('refuses a placeholder inside a template or a condition', () => {
    const inTemplate = {
      ...fillWithPlaceholder,
      value: { kind: 'template', text: PASSWORD },
    };
    const inCondition = {
      kind: 'if',
      offsetMs: 0,
      pageId: 'page1',
      condition: {
        predicate: {
          kind: 'url',
          operator: 'contains',
          value: { kind: 'literal', text: ECHO },
        },
      },
      then: [],
      else: [],
    };

    expect(resolve([maskedVisit, inTemplate]).problems[0]?.path).toBe(
      'events[1].value.text',
    );
    expect(resolve([inCondition]).problems[0]?.path).toBe(
      'events[0].condition.predicate.value.text',
    );
  });

  it('refuses a key that names no masked field', () => {
    const events = [{ ...visit, url: { masked: '9/url' } }];

    expect(resolve(events).problems).toStrictEqual([
      {
        path: 'events[0].url',
        message: 'names no masked field of this recording',
      },
    ]);
  });

  it('refuses a placeholder in the inputs', () => {
    const result = resolve([visit], [{ name: 'a', default: PASSWORD }]);

    expect(result.problems).toStrictEqual([
      {
        path: 'inputs[0].default',
        message: 'a masked placeholder cannot be used in inputs',
      },
    ]);
  });

  it('warns about each masked value a proposal no longer uses', () => {
    const result = resolve([maskedVisit, user]);

    expect(result.problems).toStrictEqual([]);
    expect(result.warnings).toStrictEqual([
      'the masked value of step 2 is no longer used',
      'the masked value of step 3 is no longer used',
    ]);
  });

  it('numbers the steps of branches in run order', () => {
    const repeat = {
      kind: 'repeat',
      offsetMs: 0,
      pageId: 'page1',
      until: { predicate: { kind: 'element', state: 'visible' }, windowMs: 1 },
      maxIterations: 1,
      ifExhausted: 'continue',
      body: [fillWithPlaceholder],
    };

    const result = resolve([maskedVisit, repeat]);

    expect(result.problems).toStrictEqual([]);
    expect(JSON.stringify(result.events)).toContain(SECRET);
  });

  it('never puts a stored value in a problem or a warning', () => {
    const events = [
      other,
      fillWithPlaceholder,
      { ...visit, url: { masked: 'zzz' } },
    ];

    const { problems, warnings } = resolve(events);

    expect(problems.length + warnings.length).toBeGreaterThan(0);
    expect(JSON.stringify([problems, warnings])).not.toMatch(/hunter2|next=/u);
  });

  it('passes a payload without placeholders through untouched', () => {
    expect(resolve([search]).events).toStrictEqual([search]);
    expect(resolve('not a list').events).toBe('not a list');
  });
});
