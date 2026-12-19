import { describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import {
  BASIC_RECORDING,
  recordingOf,
} from '../../support/golden-recordings.ts';

const [FIRST_PAGE] = BASIC_RECORDING.events;
const FILL = BASIC_RECORDING.events[5] as Extract<
  RecordingEvent,
  { kind: 'fill' }
>;
const INPUTS: readonly InputDeclaration[] = [
  {
    name: 'from',
    type: 'date',
    description: 'First day */ evil();',
    isRequired: false,
    default: { kind: 'relative', days: 1 },
  },
  { name: 'pin', type: 'string', isRequired: true, isSensitive: true },
];

function scriptOf(events: readonly RecordingEvent[], inputs = INPUTS): string {
  return generateScript(
    recordingOf([FIRST_PAGE, ...events], {
      schemaVersion: 3,
      ...(inputs.length === 0 ? {} : { inputs }),
    }),
  );
}

describe('generateScript with inputs', () => {
  it('reads the inputs before it opens a browser, and lists them up top', () => {
    const script = scriptOf([]);
    const lines = script.split('\n');
    expect(lines.slice(2, 5)).toEqual([
      '// Input from: date, optional.',
      '// Input pin: string, required.',
      `// Run it by hand with the inputs as JSON: BROWSER_RECORDER_INPUTS='{"name":"value"}' node script.mjs`,
    ]);
    const read = script.indexOf(
      'const inputs = await readInputs([{"name":"from","type":"date","isRequired":false,"default":{"kind":"relative","days":1}},{"name":"pin","type":"string","isRequired":true,"isSensitive":true}]);',
    );
    expect(read).toBeGreaterThan(script.indexOf('function withInputs('));
    expect(read).toBeLessThan(script.indexOf('await openContext('));
    expect(script).toContain(
      'const rt = withInputs(createRuntime(context, { close }), inputs);',
    );
    expect(script).not.toContain('evil');
  });

  it('carries no inputs code for a recording without inputs', () => {
    const script = scriptOf([FILL], []);
    expect(script).not.toContain('readInputs');
    expect(script).toContain('const rt = createRuntime(context, { close });');
  });

  it('types an input or a template through the runtime', () => {
    const script = scriptOf([
      { ...FILL, value: { kind: 'input', name: 'pin' }, isSensitive: true },
      { ...FILL, value: { kind: 'template', text: 'from {from|iso}' } },
    ]);
    expect(script).toContain(
      'const input1 = rt.fill(page1.getByLabel("Email", { exact: true }), rt.text([{ name: "pin" }]));',
    );
    expect(script).toContain(
      'rt.text(["from ", { name: "from", format: "iso" }])',
    );
  });

  it('writes a template without placeholders as the text it stands for', () => {
    const script = scriptOf([
      { ...FILL, value: { kind: 'template', text: 'a {{b}}' } },
    ]);
    expect(script).toContain(', "a {b}");');
  });

  it('plans a whole date input like any fill, so a text field keeps its timing', () => {
    const script = scriptOf([
      {
        ...FILL,
        value: {
          kind: 'input',
          name: 'from',
          format: 'd MMMM yyyy',
          language: 'es',
        },
      },
    ]);
    expect(script).toContain(
      'const input1 = rt.fillDay(page1.getByLabel("Email", { exact: true }), { name: "from", format: "d MMMM yyyy", language: "es" });',
    );
    expect(script).toContain(
      'await rt.at(2100, { input: input1, page: page1 }); rt.mark(1);\n  await input1.perform();',
    );
  });

  it('opens a URL template through the origin it writes out', () => {
    const script = scriptOf([
      {
        kind: 'goto',
        offsetMs: 0,
        pageId: 'page1',
        url: { kind: 'template', text: 'https://clinic.example/s?d={from}' },
      },
    ]);
    expect(script).toContain(
      'await page1.goto(rt.url("https:\\u002F\\u002Fclinic.example", ["https:\\u002F\\u002Fclinic.example\\u002Fs?d=", { name: "from" }]));',
    );
  });
});
