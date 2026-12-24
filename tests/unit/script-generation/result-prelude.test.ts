import { describe, expect, it, vi } from 'vitest';

import { TRANSFORM_CASES } from '../../support/result-cases.ts';
import {
  loadResultRig,
  type DeclaredResult,
  type FakeLocator,
  type ResultRuntime,
} from '../../support/load-result-prelude.ts';

const rig = loadResultRig();
const PAGE = {
  isClosed: () => false,
  waitForLoadState: () => Promise.resolve(),
};

function locatorOf(
  fields: Partial<{
    count: number;
    text: string;
    attribute: string | null;
    isPassword: boolean;
    items: readonly string[];
  }> = {},
): FakeLocator {
  const { count = 1, text = '', attribute = null, isPassword = false } = fields;
  const items = fields.items ?? [];
  const self: FakeLocator = {
    count: () => Promise.resolve(count),
    innerText: () => Promise.resolve(text),
    inputValue: () => Promise.resolve(text),
    getAttribute: () => Promise.resolve(attribute),
    evaluate: () => Promise.resolve(isPassword),
    nth: (index) =>
      locatorOf({ count: 1, text: items[index] ?? text, isPassword }),
  };
  return self;
}

function setup(declared: readonly DeclaredResult[]) {
  const lines: string[] = [];
  const conditions = rig.createConditions({
    env: {},
    sleep: () => Promise.resolve(),
    skipped: new Set<number>(),
    print: () => undefined,
    pause: () => undefined,
    guard: <T>(work: Promise<T>) => work,
  });
  const write = vi
    .spyOn(process.stdout, 'write')
    .mockImplementation((chunk: string | Uint8Array) => {
      lines.push(String(chunk));
      return true;
    });
  const rt = rig.withResults(
    {
      decide: conditions.decide,
      settle: () => Promise.resolve(),
      done: () => lines.push('::done'),
      fail: () => Promise.resolve(),
    },
    declared,
  );
  return {
    rt,
    lines,
    restore: () => {
      write.mockRestore();
    },
  };
}

const PRICE: DeclaredResult = {
  name: 'price',
  kind: 'extract',
  step: 1,
  type: 'money',
};

function extractSpec(overrides: Record<string, unknown> = {}) {
  return {
    name: 'price',
    page: PAGE,
    windowMs: 0,
    source: { kind: 'text' },
    multiple: null,
    transforms: [],
    isRequired: true,
    isSensitiveField: false,
    ...overrides,
  };
}

function markers(lines: readonly string[]): Record<string, unknown>[] {
  return lines
    .filter((line) => line.startsWith('::result '))
    .map(
      (line) =>
        JSON.parse(line.slice('::result '.length)) as Record<string, unknown>,
    );
}

async function run(
  rt: ResultRuntime,
  body: () => Promise<void>,
): Promise<unknown> {
  try {
    await body();
    return null;
  } catch (error) {
    return error;
  }
}

describe('src/script-generation/domain/result-prelude.ts', () => {
  describe('transform conformance table', () => {
    it.each(TRANSFORM_CASES)('$title', (row) => {
      {
        const apply = () => rig.applyTransforms(row.text, row.transforms);
        if (row.code === undefined) {
          expect(apply()).toEqual(row.expected);
          return;
        }
        expect(apply).toThrow(expect.objectContaining({ code: row.code }));
      }
    });
  });

  describe('extract', () => {
    it('reads and parses a value, then reports it as ok', async () => {
      const { rt, lines, restore } = setup([PRICE]);
      const spec = extractSpec({
        transforms: [{ kind: 'money', decimal: ',', group: '.' }],
      });
      await rt.extract(spec, locatorOf({ text: '1.234,56 \u20ac' }));
      rt.finishResults(true);
      restore();
      expect(markers(lines)).toEqual([
        {
          ...PRICE,
          status: 'ok',
          value: { amount: 1234.56, currency: 'EUR' },
        },
      ]);
    });

    it('reports an optional missing element as missing with null', async () => {
      const { rt, lines, restore } = setup([PRICE]);
      await rt.extract(
        extractSpec({ isRequired: false }),
        locatorOf({ count: 0 }),
      );
      rt.finishResults(true);
      restore();
      expect(markers(lines)[0]).toMatchObject({
        status: 'missing',
        value: null,
      });
    });

    it('fails a required missing element with not-found', async () => {
      const { rt, lines, restore } = setup([PRICE]);
      const error = await run(rt, () =>
        rt.extract(extractSpec(), locatorOf({ count: 0 })),
      );
      rt.finishResults(false);
      restore();
      expect(error).toMatchObject({ code: 'not-found' });
      expect(markers(lines)[0]).toMatchObject({ status: 'not-found' });
    });

    it('reports an ambiguous locator, never the first match', async () => {
      const { rt, lines, restore } = setup([PRICE]);
      const error = await run(rt, () =>
        rt.extract(extractSpec(), locatorOf({ count: 3, text: 'x' })),
      );
      rt.finishResults(false);
      restore();
      expect(error).toMatchObject({ code: 'ambiguous-locator' });
      expect(markers(lines)[0]).toMatchObject({
        status: 'error',
        code: 'ambiguous-locator',
        value: null,
      });
    });

    it('reports unreadable text as parse-failed, not missing', async () => {
      const { rt, lines, restore } = setup([PRICE]);
      const spec = extractSpec({
        transforms: [{ kind: 'number', decimal: '.', group: ',' }],
      });
      await run(rt, () => rt.extract(spec, locatorOf({ text: 'N/A' })));
      rt.finishResults(false);
      restore();
      expect(markers(lines)[0]).toMatchObject({
        status: 'error',
        code: 'parse-failed',
      });
    });

    it('reads a list in page order and fails it on one bad item', async () => {
      const sizes: DeclaredResult = { ...PRICE, name: 'sizes', type: 'string' };
      const good = setup([sizes]);
      const list = extractSpec({
        name: 'sizes',
        multiple: { maxItems: 2 },
        transforms: [{ kind: 'trim' }],
      });
      await good.rt.extract(
        list,
        locatorOf({ count: 3, items: [' S ', 'M', 'L'] }),
      );
      good.rt.finishResults(true);
      good.restore();
      expect(markers(good.lines)[0]).toMatchObject({ value: ['S', 'M'] });

      const bad = setup([{ ...sizes, type: 'number' }]);
      const numbers = {
        ...list,
        transforms: [{ kind: 'number', decimal: '.', group: ',' }],
      };
      await run(bad.rt, () =>
        bad.rt.extract(numbers, locatorOf({ count: 2, items: ['1', 'x'] })),
      );
      bad.rt.finishResults(false);
      bad.restore();
      expect(markers(bad.lines)[0]).toMatchObject({
        status: 'error',
        code: 'parse-failed',
        value: null,
      });
    });

    it('counts once and tells whether an element exists', async () => {
      const count = setup([{ ...PRICE, name: 'rows', type: 'number' }]);
      await count.rt.extract(
        extractSpec({ name: 'rows', source: { kind: 'count' } }),
        locatorOf({ count: 7 }),
      );
      count.rt.finishResults(true);
      count.restore();
      expect(markers(count.lines)[0]).toMatchObject({ value: 7 });

      const none = setup([{ ...PRICE, name: 'rows', type: 'number' }]);
      await none.rt.extract(
        extractSpec({ name: 'rows', source: { kind: 'count' } }),
        locatorOf({ count: 0 }),
      );
      none.rt.finishResults(true);
      none.restore();
      expect(markers(none.lines)[0]).toMatchObject({
        status: 'ok',
        value: 0,
      });
    });

    it('refuses a password field and a sensitive value source', async () => {
      const password = setup([PRICE]);
      await run(password.rt, () =>
        password.rt.extract(
          extractSpec(),
          locatorOf({ text: 'secret', isPassword: true }),
        ),
      );
      password.restore();
      expect(password.lines).toEqual([]);
      const flagged = setup([PRICE]);
      await run(flagged.rt, () =>
        flagged.rt.extract(
          extractSpec({ source: { kind: 'value' }, isSensitiveField: true }),
          locatorOf({ text: 'secret' }),
        ),
      );
      flagged.rt.finishResults(false);
      flagged.restore();
      expect(markers(flagged.lines)[0]).toMatchObject({
        code: 'sensitive-source',
        value: null,
      });
    });

    it('refuses a text longer than the string limit', async () => {
      const { rt, lines, restore } = setup([{ ...PRICE, type: 'string' }]);
      await run(rt, () =>
        rt.extract(extractSpec(), locatorOf({ text: 'a'.repeat(2001) })),
      );
      rt.finishResults(false);
      restore();
      expect(markers(lines)[0]).toMatchObject({ code: 'limit-exceeded' });
    });
  });

  describe('results at the end of a run', () => {
    it('reports a result that never ran as skipped, in declared order', () => {
      const first = { ...PRICE, name: 'a', step: 1 };
      const second = { ...PRICE, name: 'b', step: 2 };
      const { rt, lines, restore } = setup([first, second]);
      rt.finishResults(true);
      restore();
      expect(
        markers(lines).map((each) => [each['name'], each['status']]),
      ).toEqual([
        ['a', 'skipped'],
        ['b', 'skipped'],
      ]);
    });

    it('keeps the last iteration when a result runs again', async () => {
      const { rt, lines, restore } = setup([{ ...PRICE, type: 'string' }]);
      await rt.extract(extractSpec(), locatorOf({ text: 'first' }));
      await rt.extract(extractSpec(), locatorOf({ text: 'last' }));
      rt.finishResults(true);
      restore();
      expect(markers(lines)).toHaveLength(1);
      expect(markers(lines)[0]).toMatchObject({ value: 'last' });
    });

    it('prints only settled results on a failure', async () => {
      const first = { ...PRICE, name: 'a', type: 'string' };
      const { rt, lines, restore } = setup([first, { ...first, name: 'b' }]);
      await rt.extract(extractSpec({ name: 'a' }), locatorOf({ text: 'x' }));
      rt.finishResults(false);
      restore();
      expect(markers(lines).map((each) => each['name'])).toEqual(['a']);
    });
  });

  describe('assert', () => {
    const flag: DeclaredResult = {
      name: 'isAvailable',
      kind: 'assert',
      step: 3,
      type: 'boolean',
    };
    const spec = { name: 'isAvailable', page: PAGE, windowMs: 0 };

    it('passes when the condition holds and is false when it does not', async () => {
      const yes = setup([flag]);
      await yes.rt.assert({ ...spec, onFalse: 'continue' }, (probe) =>
        Promise.resolve(probe.compare(1, '>', 0)),
      );
      yes.rt.finishResults(true);
      yes.restore();
      expect(markers(yes.lines)[0]).toMatchObject({
        status: 'passed',
        value: true,
      });

      const no = setup([flag]);
      await no.rt.assert({ ...spec, onFalse: 'continue' }, (probe) =>
        Promise.resolve(probe.compare(0, '>', 0)),
      );
      no.rt.finishResults(true);
      no.restore();
      expect(markers(no.lines)[0]).toMatchObject({
        status: 'false',
        value: false,
      });
    });

    it('stops the run on a false assertion and skips what never ran', async () => {
      const other = { ...flag, name: 'later', step: 5 };
      const { rt, lines, restore } = setup([flag, other]);
      const error = await run(rt, () =>
        rt.assert({ ...spec, onFalse: 'stop' }, (probe) =>
          Promise.resolve(probe.compare(0, '>', 0)),
        ),
      );
      await rt.finish(error);
      restore();
      expect(
        markers(lines).map((each) => [each['name'], each['status']]),
      ).toEqual([
        ['isAvailable', 'false'],
        ['later', 'skipped'],
      ]);
      expect(lines).toContain('::done');
    });

    it('reads an extracted number as the subject and refuses a missing one', async () => {
      const { rt, restore } = setup([PRICE, flag]);
      await rt.extract(
        extractSpec({
          transforms: [{ kind: 'number', decimal: '.', group: ',' }],
        }),
        locatorOf({ text: '1299' }),
      );
      expect(rt.resultNumber('price')).toBe(1299);
      expect(() => rt.resultNumber('other')).toThrow(
        expect.objectContaining({ code: 'missing-subject' }),
      );
      restore();
    });

    it('reports a closed page as an error, never false', async () => {
      const { rt, lines, restore } = setup([flag]);
      const closed = { ...PAGE, isClosed: () => true };
      const error = await run(rt, () =>
        rt.assert({ ...spec, page: closed, onFalse: 'continue' }, (probe) =>
          Promise.resolve(probe.compare(1, '>', 0)),
        ),
      );
      rt.finishResults(false);
      restore();
      expect(error).toBeInstanceOf(Error);
      expect(markers(lines)[0]).toMatchObject({
        status: 'error',
        code: 'page-closed',
      });
    });
  });

  describe('failures without a specific cause', () => {
    const failing = (error: Error): FakeLocator => ({
      ...locatorOf(),
      innerText: () => Promise.reject(error),
    });
    const timeout = Object.assign(
      new Error(
        'locator.innerText: Timeout 1000ms exceeded.\n  waiting for .closed-banner',
      ),
      { name: 'TimeoutError' },
    );

    it.each([
      ['a timeout that mentions closed', timeout, 'not-found'],
      ['an unknown error', new Error('Node is not an element'), 'parse-failed'],
      [
        'a closed target',
        new Error('locator.innerText: Target page has been closed'),
        'page-closed',
      ],
    ])('records %s', async (_title, failure, code) => {
      const { rt, lines, restore } = setup([PRICE]);
      await run(rt, () => rt.extract(extractSpec(), failing(failure)));
      rt.finishResults(false);
      restore();
      expect(markers(lines)[0]).toMatchObject({ status: 'error', code });
    });

    it('bounds the password check with a timeout', async () => {
      const { rt, restore } = setup([PRICE]);
      const evaluate = vi.fn(() => Promise.resolve(false));
      await rt.extract(extractSpec(), { ...locatorOf(), evaluate });
      restore();
      expect(evaluate).toHaveBeenCalledWith(expect.any(Function), undefined, {
        timeout: 1000,
      });
    });

    it('refuses the value attribute of a sensitive field', async () => {
      const { rt, lines, restore } = setup([PRICE]);
      await run(rt, () =>
        rt.extract(
          extractSpec({
            source: { kind: 'attribute', name: 'VALUE' },
            isSensitiveField: true,
          }),
          locatorOf({ attribute: 'secret' }),
        ),
      );
      rt.finishResults(false);
      restore();
      expect(markers(lines)[0]).toMatchObject({ code: 'sensitive-source' });
    });
  });
});
