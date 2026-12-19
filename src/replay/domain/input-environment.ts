import type { ResolvedInputs } from '../../shared/domain/recording-inputs.ts';

const INPUTS_ENV = 'BROWSER_RECORDER_INPUTS';
const TODAY_ENV = 'BROWSER_RECORDER_TODAY';

/**
 * The variables that carry a run's inputs to the script. The values are
 * always set, empty without inputs, so a value in the user's shell never
 * reaches a run. The day the relative dates were read on is pinned too, so
 * the script's conditions see the same day, unless the parent pinned one:
 * that is the day the values were already read against.
 */
export function inputEnvironment(
  inputs: ResolvedInputs | undefined,
  parentEnv: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const isPinned = (parentEnv[TODAY_ENV] ?? '') !== '';
  return {
    [INPUTS_ENV]: JSON.stringify(inputs?.values ?? {}),
    ...(inputs === undefined || isPinned ? {} : { [TODAY_ENV]: inputs.today }),
  };
}
