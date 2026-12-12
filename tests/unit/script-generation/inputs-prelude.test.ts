import { afterEach, describe, expect, it, vi } from 'vitest';

import { conditionPrelude } from '../../../src/script-generation/domain/condition-prelude.ts';
import { inputsPrelude } from '../../../src/script-generation/domain/inputs-prelude.ts';
import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import type { InputResolution } from '../../../src/shared/domain/resolve-inputs.ts';
import { INPUT_CASES, INPUT_CASES_TODAY } from '../../support/input-cases.ts';
import { rig, run } from '../../support/input-prelude-rig.ts';

type Env = Readonly<Record<string, string | undefined>>;
interface Inputs {
  readonly types: ReadonlyMap<string, string>;
  readonly values: Readonly<Record<string, unknown>>;
}
interface Part {
  readonly name: string;
  readonly format?: string;
  readonly language?: string;
}
interface FakeLocator {
  readonly getAttribute: () => Promise<string | null>;
  readonly fill: (value: string) => Promise<void>;
}
interface Runtime {
  readonly input: (name: string) => unknown;
  readonly text: (parts: readonly (string | Part)[]) => string;
  readonly url: (origin: string, parts: readonly (string | Part)[]) => string;
  readonly fillDay: (
    locator: FakeLocator,
    part: Part,
    options?: { readonly isFocused: boolean },
  ) => { readonly perform: () => Promise<unknown> };
}
interface InputsModule {
  readonly resolveInputValues: (
    declarations: readonly InputDeclaration[],
    supplied: Readonly<Record<string, unknown>>,
    today: string,
  ) => InputResolution;
  readonly readInputs: (
    declarations: readonly InputDeclaration[],
    env: Env,
  ) => Inputs | Promise<never>;
  readonly formatInputDay: (
    day: string,
    format?: string,
    language?: string,
  ) => string;
  readonly plainNumber: (value: number) => string;
  readonly isoWeekOf: (day: string) => string;
  readonly withInputs: (rt: object, inputs: Inputs) => Runtime;
}

// The inputs prelude runs after the script prelude, whose day helpers it uses.
function loadInputsPrelude(): InputsModule {
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    `const DEFAULT_WAIT_MS = 1;\n${conditionPrelude}\n${inputsPrelude}\nreturn { resolveInputValues, readInputs, formatInputDay, plainNumber, isoWeekOf, withInputs };`,
  ) as () => InputsModule;
  return factory();
}

const prelude = loadInputsPrelude();
const PIN: InputDeclaration = { name: 'pin', type: 'string', isRequired: true };
const FROM: InputDeclaration = {
  name: 'from',
  type: 'date',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
};
const PEOPLE: InputDeclaration = {
  name: 'people',
  type: 'number',
  isRequired: true,
};

function inputsOf(values: Record<string, unknown>): Inputs {
  const types = new Map([
    ['from', 'date'],
    ['people', 'number'],
    ['q', 'string'],
  ]);
  return { types, values };
}

function capturedError(env: Env, declarations = [PIN]): string {
  const write = vi
    .spyOn(process.stdout, 'write')
    .mockImplementation(() => true);
  // A refusal never settles: the script exits once the line is written.
  void prelude.readInputs(declarations, env);
  return String(write.mock.lastCall?.[0]);
}

describe('inputsPrelude', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(INPUT_CASES)('resolves $title like the app does', (entry) => {
    expect(
      prelude.resolveInputValues(
        entry.declarations,
        entry.supplied,
        entry.today ?? INPUT_CASES_TODAY,
      ),
    ).toEqual(entry.expected);
  });

  describe('readInputs', () => {
    it('reads the values and the pinned day from the environment', () => {
      const inputs = prelude.readInputs([FROM, PEOPLE], {
        BROWSER_RECORDER_INPUTS: '{"people":"2"}',
        BROWSER_RECORDER_TODAY: '2027-01-31',
      }) as Inputs;
      expect(inputs.values).toEqual({ from: '2027-02-01', people: 2 });
      expect(inputs.types.get('from')).toBe('date');
    });

    it('prints every problem on one error line and never the value', () => {
      expect(
        capturedError({ BROWSER_RECORDER_INPUTS: '{"pinn":"s3cret"}' }),
      ).toBe(
        '::error - "Input \\"pinn\\" is not declared; this recording declares pin. Input \\"pin\\" is required."\n',
      );
    });

    it('refuses a variable that is not a JSON object or is too large', () => {
      expect(capturedError({ BROWSER_RECORDER_INPUTS: '[1]' })).toContain(
        'BROWSER_RECORDER_INPUTS must hold a JSON object',
      );
      expect(capturedError({ BROWSER_RECORDER_INPUTS: '{' })).toContain(
        'must hold a JSON object',
      );
      expect(
        capturedError({ BROWSER_RECORDER_INPUTS: `"${'a'.repeat(16_385)}"` }),
      ).toContain('must hold at most 16384 bytes');
    });

    it('refuses a pinned day that does not exist', () => {
      expect(
        capturedError({
          BROWSER_RECORDER_INPUTS: '{"pin":"1"}',
          BROWSER_RECORDER_TODAY: '2027-02-30',
        }),
      ).toContain('BROWSER_RECORDER_TODAY must be a day written yyyy-MM-dd');
    });
  });

  it('writes a day in every format and both languages', () => {
    const day = '2027-01-05';
    expect(prelude.formatInputDay(day)).toBe('2027-01-05');
    expect(prelude.formatInputDay(day, 'iso')).toBe('2027-01-05');
    expect(prelude.formatInputDay(day, 'dd/MM/yyyy')).toBe('05/01/2027');
    expect(prelude.formatInputDay(day, 'MM/dd/yyyy')).toBe('01/05/2027');
    expect(prelude.formatInputDay(day, 'd MMMM yyyy')).toBe('5 January 2027');
    expect(prelude.formatInputDay('2027-12-15', 'd MMMM yyyy', 'es')).toBe(
      '15 de diciembre de 2027',
    );
  });

  it('writes numbers as plain decimals', () => {
    expect(prelude.plainNumber(2)).toBe('2');
    expect(prelude.plainNumber(-12.5)).toBe('-12.5');
    expect(prelude.plainNumber(1e21)).toBe('1000000000000000000000');
    expect(prelude.plainNumber(1e-7)).toBe('0.0000001');
  });

  it('expands a tiny or huge exponent without rounding', () => {
    expect(prelude.plainNumber(1e-21)).toBe('0.000000000000000000001');
    expect(prelude.plainNumber(-1.5e-21)).toBe('-0.0000000000000000000015');
    expect(prelude.plainNumber(1.5e22)).toBe('15000000000000000000000');
  });

  it('finds the ISO week of a day across a year boundary', () => {
    expect(prelude.isoWeekOf('2027-01-01')).toBe('2026-W53');
    expect(prelude.isoWeekOf('2027-01-04')).toBe('2027-W01');
    expect(prelude.isoWeekOf('2027-12-31')).toBe('2027-W52');
  });

  it('keeps a year below 100 in the ISO week', () => {
    expect(prelude.isoWeekOf('0099-01-05')).toBe('0099-W02');
    expect(prelude.isoWeekOf('2027-01-05')).toBe('2027-W01');
  });

  describe('withInputs', () => {
    const rt = prelude.withInputs(
      {},
      inputsOf({ from: '2027-01-05', people: 2, q: 'a/b?c=d&e#f' }),
    );

    it('renders text from literal parts and formatted inputs', () => {
      expect(
        rt.text([
          { name: 'people' },
          ' from ',
          { name: 'from', format: 'dd/MM/yyyy' },
        ]),
      ).toBe('2 from 05/01/2027');
      expect(rt.input('people')).toBe(2);
      expect(() => rt.input('missing')).toThrow('Input "missing" has no value');
    });

    it('encodes every value in an address and keeps its origin', () => {
      expect(
        rt.url('https://clinic.example', [
          'https://clinic.example/s?q=',
          { name: 'q' },
        ]),
      ).toBe('https://clinic.example/s?q=a%2Fb%3Fc%3Dd%26e%23f');
      expect(() =>
        rt.url('https://clinic.example', ['https://evil.example/']),
      ).toThrow('The address left https://clinic.example');
    });
  });

  describe('fillDay', () => {
    function locatorOf(type: string | null): FakeLocator & {
      readonly filled: string[];
    } {
      const filled: string[] = [];
      return {
        filled,
        getAttribute: () => Promise.resolve(type),
        fill: (value) => {
          filled.push(value);
          return Promise.resolve();
        },
      };
    }

    interface FillOptions {
      readonly isFocused?: boolean;
      readonly nativeValue: () => Promise<string | null>;
    }

    /** A fill that does what the runtime's does with a native value. */
    function fillRig() {
      const typed: string[] = [];
      const seen: (boolean | undefined)[] = [];
      const fill = (
        locator: FakeLocator,
        text: string,
        options: FillOptions,
      ) => {
        seen.push(options.isFocused);
        return {
          perform: async () => {
            const native = await options.nativeValue();
            if (native === null) typed.push(text);
            else await locator.fill(native);
          },
        };
      };
      return { typed, seen, fill };
    }

    it('gives each native date field the value it takes', async () => {
      const { fill } = fillRig();
      const rt = prelude.withInputs({ fill }, inputsOf({ from: '2027-01-05' }));
      const cases = [
        ['date', '2027-01-05'],
        ['month', '2027-01'],
        ['week', '2027-W01'],
        ['DATETIME-LOCAL', '2027-01-05T00:00'],
      ] as const;
      for (const [type, value] of cases) {
        const locator = locatorOf(type);
        await rt.fillDay(locator, { name: 'from' }).perform();
        expect(locator.filled).toEqual([value]);
      }
    });

    it('plans the typing of a day into a text field like any fill', async () => {
      const { typed, seen, fill } = fillRig();
      const rt = prelude.withInputs({ fill }, inputsOf({ from: '2027-01-05' }));
      const plan = rt.fillDay(
        locatorOf(null),
        { name: 'from', format: 'd MMMM yyyy', language: 'es' },
        { isFocused: true },
      );
      await plan.perform();
      expect(typed).toEqual(['5 de enero de 2027']);
      expect(seen).toEqual([true]);
    });

    it('refuses a field a day cannot go into, naming its type', async () => {
      const { fill } = fillRig();
      const rt = prelude.withInputs({ fill }, inputsOf({ from: '2027-01-05' }));
      await expect(
        rt.fillDay(locatorOf('checkbox'), { name: 'from' }).perform(),
      ).rejects.toThrow(
        'A date cannot be filled into an input of type "checkbox"',
      );
    });
  });

  describe('fillDay through the input prelude', () => {
    function wired(type: string | null) {
      const subject = rig();
      const field = {
        getAttribute: () => Promise.resolve(type),
        fill: (value: string) => {
          subject.log.push(`field.fill:${value}`);
          return Promise.resolve();
        },
      };
      const rt = prelude.withInputs(
        { fill: subject.input.fill },
        inputsOf({ from: '2027-01-05' }),
      );
      return { subject, plan: rt.fillDay(field, { name: 'from' }) };
    }

    it('sets a native day after arming, without leading a typing', async () => {
      const { subject, plan } = wired('date');
      await run(plan as never);
      expect(subject.log).toStrictEqual(['arm', 'field.fill:2027-01-05']);
    });

    it('types the day into a text field after a typing lead', async () => {
      const { subject, plan } = wired('text');
      await run(plan as never, 321);
      expect(subject.log).toContain('typing.lead:321:false');
      expect(subject.log.at(-1)).toBe('typing.finish:2027-01-05');
    });

    it('still refuses a checkbox through perform, after a quiet lead', async () => {
      const { plan } = wired('checkbox');
      const input = plan as unknown as {
        lead: (deadline: number) => Promise<void>;
        perform: () => Promise<void>;
      };
      await input.lead(100);
      await expect(input.perform()).rejects.toThrow(
        'A date cannot be filled into an input of type "checkbox"',
      );
    });

    it('still fails a missing element through perform', async () => {
      const subject = rig();
      const missing = new Error('no such element');
      const field = {
        getAttribute: () => Promise.reject(missing),
        fill: () => Promise.resolve(),
      };
      const rt = prelude.withInputs(
        { fill: subject.input.fill },
        inputsOf({ from: '2027-01-05' }),
      );
      const plan = rt.fillDay(field, { name: 'from' }) as unknown as {
        lead: (deadline: number) => Promise<void>;
        perform: () => Promise<void>;
      };
      await plan.lead(100);
      await expect(plan.perform()).rejects.toBe(missing);
    });
  });
});
