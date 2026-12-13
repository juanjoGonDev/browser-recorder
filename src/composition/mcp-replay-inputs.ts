import type { Recording } from '../shared/domain/recording.ts';
import type { ResolvedInputs } from '../shared/domain/recording-inputs.ts';
import { resolveInputs } from '../shared/domain/resolve-inputs.ts';

export function resolveMcpReplayInputs(
  recording: Recording,
  supplied: Readonly<Record<string, unknown>>,
  today: string,
): ResolvedInputs | null {
  const declarations = recording.inputs ?? [];
  if (declarations.length === 0 && Object.keys(supplied).length === 0) {
    return null;
  }
  const resolution = resolveInputs(declarations, supplied, today);
  if (resolution.kind === 'resolved')
    return { values: resolution.values, today };
  throw new Error(resolution.issues.map((issue) => issue.message).join('\n'));
}
