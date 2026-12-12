import { Linter } from 'eslint';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import {
  BASIC_RECORDING,
  recordingOf,
} from '../../support/golden-recordings.ts';

// The JavaScript inside the prelude strings is the one code in src/ that ESLint
// never sees, so the limits of AGENTS.md are checked here, on the generated
// scripts: a plain one and ones that carry the certificate or inputs prelude.
const MAX_LINES = 40;
const MAX_PARAMETERS = 3;
const MAX_COMPLEXITY = 10;
const MAX_DEPTH = 3;
const MAX_NESTED_CALLBACKS = 3;
const CERTIFICATE = {
  id: 'c0ffee00-1234-4abc-9def-0123456789ab',
  origins: ['https://sede.example-tax.test'],
};

interface Exemption {
  readonly name: string;
  readonly limit: 'lines' | 'parameters';
  readonly reason: string;
}

const FACTORY_REASON = 'a factory owns the closure that its members share';
// Every function that is allowed over a size or parameter limit, by name, with
// the reason (design decision 17). The list is exact: a new long function is
// missing from it and fails, and an entry that no function needs fails too.
const EXEMPTIONS: readonly Exemption[] = [
  { name: 'createRuntime', limit: 'lines', reason: FACTORY_REASON },
  { name: 'createInput', limit: 'lines', reason: FACTORY_REASON },
  { name: 'createPointing', limit: 'lines', reason: FACTORY_REASON },
  { name: 'createTyping', limit: 'lines', reason: FACTORY_REASON },
  { name: 'createWheeling', limit: 'lines', reason: FACTORY_REASON },
  { name: 'createScrolling', limit: 'lines', reason: FACTORY_REASON },
  { name: 'createEvidence', limit: 'lines', reason: FACTORY_REASON },
  { name: 'createNavigationTracker', limit: 'lines', reason: FACTORY_REASON },
  { name: 'createBlockDetection', limit: 'lines', reason: FACTORY_REASON },
  {
    name: 'armWheelProbe',
    limit: 'lines',
    reason: 'serialized whole into the isolated world, so its helpers nest',
  },
  {
    name: 'check',
    limit: 'parameters',
    reason: 'the older block detection, outside this change',
  },
];

interface Offender {
  readonly name: string;
  readonly what: string;
}

function nameOf(node: ts.Node): string {
  const named = node as { name?: ts.Node };
  if (named.name !== undefined) return named.name.getText();
  const parent = node.parent as { name?: ts.Node } | undefined;
  return parent?.name?.getText() ?? '(anonymous)';
}

function sizeOverages(text: string): Offender[] {
  const source = ts.createSourceFile(
    'script.mjs',
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  const found: Offender[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && 'body' in node) {
      const first = source.getLineAndCharacterOfPosition(node.getStart()).line;
      const last = source.getLineAndCharacterOfPosition(node.getEnd()).line;
      const name = nameOf(node);
      if (last - first + 1 > MAX_LINES) found.push({ name, what: 'lines' });
      if (node.parameters.length > MAX_PARAMETERS)
        found.push({ name, what: 'parameters' });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const unexempted = (overages: readonly Offender[]): Offender[] =>
  overages.filter(
    (over) =>
      !EXEMPTIONS.some(
        (item) => item.name === over.name && item.limit === over.what,
      ),
  );

function shapeOffenders(text: string): Offender[] {
  const messages = new Linter().verify(text, [
    {
      languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
      rules: {
        complexity: ['error', MAX_COMPLEXITY],
        'max-depth': ['error', MAX_DEPTH],
        'max-nested-callbacks': ['error', MAX_NESTED_CALLBACKS],
      },
    },
  ]);
  return messages.map((message) => ({
    name: `line ${String(message.line)}`,
    what: message.message,
  }));
}

const SCRIPTS = [
  ['a plain script', generateScript(BASIC_RECORDING)],
  [
    'a script with the certificate prelude',
    generateScript(
      recordingOf(BASIC_RECORDING.events, { certificate: CERTIFICATE }),
    ),
  ],
  [
    'a script with the inputs prelude',
    generateScript(
      recordingOf(BASIC_RECORDING.events, {
        inputs: [{ name: 'from', type: 'date', isRequired: true }],
      }),
    ),
  ],
  [
    'a script with the inspection prelude',
    generateScript(BASIC_RECORDING, { stopBefore: 1 }),
  ],
] as const;

describe('the generated script prelude', () => {
  it('carries the certificate prelude in the second script, so the scan reaches it', () => {
    expect(SCRIPTS[1][1]).toContain('function parseHandoff(');
    expect(SCRIPTS[0][1]).not.toContain('function parseHandoff(');
    expect(SCRIPTS[2][1]).toContain('function withInputs(');
    expect(SCRIPTS[3][1]).toContain('function inspectPage(');
    expect(SCRIPTS[0][1]).not.toContain('function inspectPage(');
  });

  it.each(SCRIPTS)(
    'keeps every function within the size and parameter limits in %s, but the listed ones',
    (_name, text) => {
      expect(unexempted(sizeOverages(text))).toStrictEqual([]);
    },
  );

  it('has no exemption that no function needs', () => {
    const over = SCRIPTS.flatMap(([, text]) => sizeOverages(text));

    expect(
      EXEMPTIONS.filter(
        (item) =>
          !over.some(
            (entry) => entry.name === item.name && entry.what === item.limit,
          ),
      ),
    ).toStrictEqual([]);
  });

  it.each(SCRIPTS)(
    'keeps every function within the complexity, depth and callback limits in %s',
    (_name, text) => {
      expect(shapeOffenders(text)).toStrictEqual([]);
    },
  );

  it('documents a reason for every exemption', () => {
    expect(EXEMPTIONS.filter((item) => item.reason.length === 0)).toStrictEqual(
      [],
    );
  });

  it('detects a function over the size and parameter limits that is not listed', () => {
    const body = Array.from({ length: 45 }, () => '  work();').join('\n');

    const found = unexempted(
      sizeOverages(
        `function long(a) {\n${body}\n}\nfunction wide(a, b, c, d) {}\nfunction createRuntime(a) {\n${body}\n}`,
      ),
    );

    expect(found.map((item) => `${item.name}:${item.what}`)).toStrictEqual([
      'long:lines',
      'wide:parameters',
    ]);
  });

  it('detects a function of complexity 11 and one nested 4 deep', () => {
    const branches = Array.from(
      { length: 10 },
      (_unused, index) => `  if (a === ${String(index)}) work();`,
    ).join('\n');
    const nested =
      'function deep(a) { if (a) { if (a) { if (a) { if (a) work(); } } } }';

    const found = shapeOffenders(
      `function wide(a) {\n${branches}\n}\n${nested}`,
    );

    expect(found.map((item) => item.what)).toStrictEqual([
      expect.stringContaining('complexity of 11'),
      expect.stringContaining('nested too deeply'),
    ]);
  });
});
