import { describe, expect, it } from 'vitest';

import { prepareInputs } from '../../../src/cli/application/replay-inputs.ts';
import type { SuppliedInputs } from '../../../src/cli/domain/interpret-arguments.ts';
import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import {
  createFakeOutput,
  createFakeRun,
  createFakeServices,
  type FakeInputs,
} from '../../support/cli-fakes.ts';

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
const PIN: InputDeclaration = {
  name: 'pin',
  type: 'string',
  isRequired: true,
  isSensitive: true,
};
const NONE: SuppliedInputs = { pairs: [], file: null };

function rig(inputs: FakeInputs) {
  const run = createFakeRun([]);
  const services = createFakeServices([], () => Promise.resolve(run), inputs);
  const output = createFakeOutput();
  const prepare = (supplied: SuppliedInputs) =>
    prepareInputs(supplied, 'demo', { services, output });
  return { services, output, prepare };
}

describe('src/cli/application/replay-inputs.ts', () => {
  it('needs nothing for a recording without inputs', async () => {
    const { output, prepare } = rig({});
    expect(await prepare(NONE)).toStrictEqual({ kind: 'ready', inputs: null });
    expect(output.stdout()).toBe('');
  });

  it('applies the file first, then each flag, and prints the inputs line', async () => {
    const { output, services, prepare } = rig({
      declarations: [FROM, PEOPLE, PIN],
      file: { kind: 'read', values: { people: 4, pin: '4321', from: '+1' } },
    });
    const prepared = await prepare({
      pairs: [{ name: 'from', value: '+3' }],
      file: '-',
    });
    expect(prepared).toStrictEqual({
      kind: 'ready',
      inputs: {
        values: { from: '2027-01-17', people: 4, pin: '4321' },
        today: '2027-01-14',
      },
    });
    expect(services.inputFiles).toStrictEqual(['-']);
    expect(output.stdout()).toBe(
      'inputs  from=2027-01-17  people=4  pin=•••\n',
    );
    expect(output.stderr()).toBe('');
  });

  it('refuses a sensitive input in argv before reading anything', async () => {
    const { output, services, prepare } = rig({ declarations: [PIN] });
    const prepared = await prepare({
      pairs: [{ name: 'pin', value: '4321' }],
      file: 'inputs.json',
    });
    expect(prepared).toStrictEqual({ kind: 'exit', exitCode: 2 });
    expect(services.inputFiles).toStrictEqual([]);
    expect(output.stderr()).toBe(
      'Input "pin" is sensitive: pass it with --input-file, so it never shows in the process list.\n',
    );
    expect(output.stderr()).not.toContain('4321');
  });

  it('prints every problem on its own line and exits 2', async () => {
    const { output, prepare } = rig({ declarations: [FROM, PEOPLE] });
    const prepared = await prepare({
      pairs: [
        { name: 'from', value: 'tomorrow' },
        { name: 'kids', value: '1' },
      ],
      file: null,
    });
    expect(prepared).toStrictEqual({ kind: 'exit', exitCode: 2 });
    expect(output.stderr().split('\n')).toStrictEqual([
      'Input "kids" is not declared; this recording declares from, people.',
      'Input "from" must be a day written yyyy-MM-dd, today, +N or -N.',
      'Input "people" is required.',
      '',
    ]);
    expect(output.stdout()).toBe('');
  });

  it('reports a file that cannot be used', async () => {
    const { output, prepare } = rig({
      declarations: [PEOPLE],
      file: {
        kind: 'invalid',
        message: 'The inputs file must hold one JSON object.',
      },
    });
    expect(await prepare({ pairs: [], file: 'x.json' })).toStrictEqual({
      kind: 'exit',
      exitCode: 2,
    });
    expect(output.stderr()).toBe(
      'The inputs file must hold one JSON object.\n',
    );
  });

  it('refuses an input a recording without inputs never declared', async () => {
    const { output, prepare } = rig({});
    await prepare({ pairs: [{ name: 'x', value: '1' }], file: null });
    expect(output.stderr()).toBe(
      'Input "x" is not declared; this recording declares no inputs.\n',
    );
  });

  it('prints each problem without control characters', async () => {
    const mood: InputDeclaration = {
      name: 'mood',
      type: 'string',
      isRequired: true,
      options: ['a\nb', '\u001b[2J'],
    };
    const { output, prepare } = rig({ declarations: [mood] });
    const flags = { pairs: [{ name: 'mood', value: 'c' }], file: null };
    expect(await prepare(flags)).toStrictEqual({ kind: 'exit', exitCode: 2 });
    expect(output.stderr()).toBe(
      output.stderr().replace(/[\u0000-\u0009\u000b-\u001f]/gu, ''),
    );
    expect(output.stderr().split('\n')).toHaveLength(2);
  });

  it('reports a declaration that cannot be loaded, sanitized, with exit 1', async () => {
    const { services, output } = rig({});
    const failing = {
      ...services,
      inputsOf: () => Promise.reject(new Error('bad key "\u001b[2J"\nmore')),
    };
    const prepared = await prepareInputs(NONE, 'demo', {
      services: failing,
      output,
    });
    expect(prepared).toStrictEqual({ kind: 'exit', exitCode: 1 });
    expect(output.stderr()).toBe('bad key "·[2J"·more\n');
  });
});
