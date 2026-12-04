import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const GOLDEN = path.join(import.meta.dirname, 'goldens', 'basic.mjs');
const MAX_LINES = 40;
const MAX_PARAMETERS = 3;
// A factory owns the closure its members share, and the page probes are
// serialized whole: both are exempt (design decision 17). `check` belongs to
// the older block detection.
const EXEMPT = /^(create[A-Z]\w*|armWheelProbe|check)$/u;

interface Offender {
  readonly name: string;
  readonly lines: number;
  readonly parameters: number;
}

function nameOf(node: ts.Node): string {
  const named = node as { name?: ts.Node };
  if (named.name !== undefined) return named.name.getText();
  const parent = node.parent as { name?: ts.Node } | undefined;
  return parent?.name?.getText() ?? '(anonymous)';
}

function offenders(source: ts.SourceFile): Offender[] {
  const found: Offender[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && 'body' in node) {
      const { line: first } = source.getLineAndCharacterOfPosition(
        node.getStart(),
      );
      const { line: last } = source.getLineAndCharacterOfPosition(
        node.getEnd(),
      );
      const lines = last - first + 1;
      const parameters = node.parameters.length;
      const name = nameOf(node);
      const isOver = lines > MAX_LINES || parameters > MAX_PARAMETERS;
      if (isOver && !EXEMPT.test(name)) found.push({ name, lines, parameters });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe('the generated script prelude', () => {
  it('keeps every function within the size and parameter limits, factories aside', () => {
    const text = readFileSync(GOLDEN, 'utf8');
    const source = ts.createSourceFile(
      'script.mjs',
      text,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.JS,
    );

    expect(offenders(source)).toStrictEqual([]);
  });

  it('detects a function over the limits', () => {
    const body = Array.from({ length: 45 }, () => '  work();').join('\n');
    const source = ts.createSourceFile(
      'probe.js',
      `function long(a) {\n${body}\n}\nfunction wide(a, b, c, d) {}`,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.JS,
    );

    expect(offenders(source).map((item) => item.name)).toStrictEqual([
      'long',
      'wide',
    ]);
  });
});
