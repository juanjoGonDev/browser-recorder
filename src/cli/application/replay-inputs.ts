import {
  findInput,
  isSensitiveInput,
  type InputDeclaration,
  type ResolvedInputs,
} from '../../shared/domain/recording-inputs.ts';
import { sanitize } from '../../shared/domain/terminal-text.ts';
import { resolveInputs } from '../../shared/domain/resolve-inputs.ts';
import { exitCodeFor } from '../domain/exit-code.ts';
import { formatInputs } from '../domain/format-result.ts';
import type { SuppliedInputs } from '../domain/interpret-arguments.ts';
import type { CommandOutput } from './ports/command-output.ts';
import type { ReplayCommandServices } from './ports/replay-command-services.ts';

export type PreparedInputs =
  | { readonly kind: 'ready'; readonly inputs: ResolvedInputs | null }
  | { readonly kind: 'exit'; readonly exitCode: number };

interface InputsDeps {
  readonly services: ReplayCommandServices;
  readonly output: CommandOutput;
}

type Supplied =
  | { readonly kind: 'read'; readonly values: Record<string, unknown> }
  | { readonly kind: 'refused'; readonly problems: readonly string[] };

const EXIT_USAGE = exitCodeFor({ kind: 'usage' });
const EXIT_FAILURE = exitCodeFor({ kind: 'failure' });

// The process list shows argv to every local user: a secret comes on stdin
// or from a file. Checked first, so a refused run reads nothing.
function sensitiveProblems(
  supplied: SuppliedInputs,
  declarations: readonly InputDeclaration[],
): string[] {
  return supplied.pairs
    .filter((pair) => {
      const input = findInput(declarations, pair.name);
      return input !== undefined && isSensitiveInput(input);
    })
    .map(
      (pair) =>
        `Input "${pair.name}" is sensitive: pass it with --input-file, so it never shows in the process list.`,
    );
}

/** The file's values first, then each `--input` over its name. */
async function suppliedValues(
  supplied: SuppliedInputs,
  declarations: readonly InputDeclaration[],
  services: ReplayCommandServices,
): Promise<Supplied> {
  const problems = sensitiveProblems(supplied, declarations);
  if (problems.length > 0) return { kind: 'refused', problems };
  const file =
    supplied.file === null
      ? ({ kind: 'read', values: {} } as const)
      : await services.readInputFile(supplied.file);
  if (file.kind === 'invalid') {
    return { kind: 'refused', problems: [file.message] };
  }
  const flags = supplied.pairs.map((pair): [string, string] => [
    pair.name,
    pair.value,
  ]);
  return {
    kind: 'read',
    values: { ...file.values, ...Object.fromEntries(flags) },
  };
}

type Loaded =
  | {
      readonly kind: 'loaded';
      readonly declarations: readonly InputDeclaration[];
    }
  | { readonly kind: 'failed'; readonly message: string };

// A recording that fails to parse stays selectable by slug: its message may
// quote recorded text.
async function loadDeclarations(
  slug: string,
  services: ReplayCommandServices,
): Promise<Loaded> {
  try {
    return { kind: 'loaded', declarations: await services.inputsOf(slug) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { kind: 'failed', message };
  }
}

function refuse(problems: readonly string[], output: CommandOutput) {
  // A declared option can hold an escape sequence or a newline.
  output.err(problems.map((problem) => `${sanitize(problem)}\n`).join(''));
  return { kind: 'exit', exitCode: EXIT_USAGE } as const;
}

/**
 * The run's inputs, resolved before any browser starts: every problem is
 * printed, one per line, and the command exits as for a usage error.
 */
export async function prepareInputs(
  supplied: SuppliedInputs,
  slug: string,
  deps: InputsDeps,
): Promise<PreparedInputs> {
  const { services, output } = deps;
  const loaded = await loadDeclarations(slug, services);
  if (loaded.kind === 'failed') {
    output.err(`${sanitize(loaded.message)}\n`);
    return { kind: 'exit', exitCode: EXIT_FAILURE };
  }
  const { declarations } = loaded;
  const values = await suppliedValues(supplied, declarations, services);
  if (values.kind === 'refused') return refuse(values.problems, output);
  const isEmpty = Object.keys(values.values).length === 0;
  if (declarations.length === 0 && isEmpty) {
    return { kind: 'ready', inputs: null };
  }
  const today = services.today();
  const resolution = resolveInputs(declarations, values.values, today);
  if (resolution.kind === 'invalid') {
    return refuse(
      resolution.issues.map((issue) => issue.message),
      output,
    );
  }
  output.out(`${formatInputs(resolution.values, declarations)}\n`);
  return { kind: 'ready', inputs: { values: resolution.values, today } };
}
