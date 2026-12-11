/** How many run folders a recording keeps, the newest ones. */
export const MAX_KEPT_RUNS = 10;
const MAX_COLLISION_SUFFIX = 9;
const FIRST_COLLISION_SUFFIX = 2;
const RUN_FOLDER_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z(?:-[2-9])?$/u;

/**
 * UTC with `-` where ISO has `:` and `.`: a valid single path segment on every
 * OS that sorts as the instants do.
 */
function baseName(startedAt: Date): string {
  return startedAt.toISOString().replaceAll(/[:.]/gu, '-');
}

/**
 * The names a run starting at this instant may take: the plain one, then
 * `-2` to `-9` for replays that start in the same millisecond. Every name
 * sorts after the one before it and before the next millisecond.
 */
export function runFolderNames(startedAt: Date): readonly string[] {
  const base = baseName(startedAt);
  const suffixes = Array.from(
    { length: MAX_COLLISION_SUFFIX - FIRST_COLLISION_SUFFIX + 1 },
    (_, index) => `${base}-${String(index + FIRST_COLLISION_SUFFIX)}`,
  );
  return [base, ...suffixes];
}

export function isRunFolderName(name: string): boolean {
  return RUN_FOLDER_PATTERN.test(name);
}

/**
 * The run folders to delete so that the newest ones remain. Only names this
 * feature makes are considered, so a user's own file is never touched, and
 * the run just written stays whatever the clock says.
 */
export function selectRunsToRemove(
  names: readonly string[],
  justWritten: string,
): readonly string[] {
  const others = names
    .filter((name) => isRunFolderName(name) && name !== justWritten)
    .sort();
  const keptOthers = MAX_KEPT_RUNS - 1;
  return others.slice(0, Math.max(0, others.length - keptOthers));
}
