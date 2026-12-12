// Candidate scans at replay time: one element out of many, chosen by what it
// shows. `probe.scan` and `probe.some` read the candidates in document order
// and stop at the first that satisfies a check; `rt.pick` runs the same scan
// in a window of its own and hands back the chosen locator. Plain JavaScript
// inside a raw string, like every prelude: no backticks and no dollar-brace.
// Needs the condition prelude.
export const scanPrelude = String.raw`const NOT_FOUND_EXIT_CODE = 3;
const truncationWarnings = new Set();

// Nothing matched: a different end from a broken run, so a caller can tell
// "no appointment" from "the recording broke".
class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.exitCode = NOT_FOUND_EXIT_CODE;
  }
}

// One candidate: whether it satisfies the check, or why it could not be read.
async function evaluateCandidate(where, probe, item) {
  try {
    return { isMatch: (await where(probe, item)) === HOLDS, error: null };
  } catch (error) {
    if (!(error instanceof UnreadableError)) throw error;
    return { isMatch: false, error };
  }
}

// In document order, up to the cap, stopping at the first match. Every check
// resolves at once here: waiting is the window of the caller.
async function scanCandidates(locator, where, scan) {
  const { page, check, max } = scan;
  const total = await locator.count();
  const probe = createProbe(page, { ...check, isFinal: true });
  const found = { position: -1, scanned: 0, total, unreadable: 0, error: null };
  const limit = Math.min(total, max);
  for (let index = 0; index < limit && found.position < 0; index += 1) {
    const outcome = await evaluateCandidate(where, probe, locator.nth(index));
    found.scanned += 1;
    if (outcome.isMatch) found.position = index;
    if (outcome.error !== null) {
      found.unreadable += 1;
      found.error = outcome.error;
    }
  }
  return found;
}

function warnTruncated(found, scan) {
  if (found.total <= scan.max) return;
  const text = 'Only the first ' + scan.max + ' of ' + found.total + ' matching elements were checked';
  if (truncationWarnings.has(text)) return;
  truncationWarnings.add(text);
  scan.check.print?.('::warn ' + JSON.stringify(text));
}

// Candidates that all failed to read are a broken recording, not an empty
// calendar: the format, the attribute or the locator is wrong.
function assertReadable(found) {
  if (found.scanned === 0 || found.unreadable < found.scanned) return;
  const { what, detail } = found.error;
  const formats = detail === null ? '' : ' (formats tried: ' + detail + ')';
  throw new ConditionError('No candidate had a readable ' + what.replace(/^an? /u, '') + formats);
}

// Holds at the first match; before the window ends anything else is pending.
function verdictOf(found, scan) {
  if (found.position >= 0) return HOLDS;
  warnTruncated(found, scan);
  if (!scan.check.isFinal) return PENDING;
  assertReadable(found);
  return FAILS;
}

// What the chosen candidate shows is read once more just before it is used.
async function stillHolds(session, position) {
  const { spec, locator, where, check } = session;
  const probe = createProbe(spec.page, check);
  return (await evaluateCandidate(where, probe, locator.nth(position))).isMatch;
}

async function earliestHolding(session, found) {
  if (found.position <= 0) return found;
  const { spec, locator, where, check } = session;
  const earlier = await scanCandidates(locator, where, { page: spec.page, check, max: found.position });
  return earlier.position >= 0 ? earlier : found;
}

async function confirmPick(session, scanned) {
  const { spec, locator, where, check } = session;
  const found = await earliestHolding(session, scanned);
  if (await stillHolds(session, found.position)) return found;
  const scan = { page: spec.page, check, max: spec.maxCandidates };
  const again = await scanCandidates(locator, where, scan);
  if (again.position >= 0 && (await stillHolds(session, again.position))) return again;
  throw new Error('The candidates changed while step ' + spec.step + ' was picking.');
}

// The window: the same polling as a condition, so the check a loop waits for
// and the step that acts on it read the page the same way.
async function pickWithin(session) {
  const { spec, locator, where, options } = session;
  let found = null;
  const scanned = async (probe) => {
    found = await probe.scan(locator, where, spec.maxCandidates);
    return probe.verdict(found, spec.maxCandidates);
  };
  await observeCondition({ page: spec.page, windowMs: spec.windowMs }, scanned, options);
  return found;
}

function noneFound({ spec, options }) {
  if (spec.ifNone === 'skip') {
    skipSteps([spec.step, spec.step], options);
    return null;
  }
  options.print('::none ' + spec.step + ' none-found');
  throw new NotFoundError('No candidate matched the check');
}

async function choosePick(session) {
  const { spec, locator, where, options } = session;
  const found = await pickWithin(session);
  if (found.position < 0) return noneFound(session);
  const deadline = performance.now() + CONDITION_READ_TIMEOUT_MS;
  const check = { isFinal: true, today: todayOf(options.env, new Date()), deadline, print: options.print };
  const chosen = await confirmPick({ spec, locator, where, check }, found);
  options.print('::pick ' + spec.step + ' ' + (chosen.position + 1) + ' ' + chosen.scanned);
  return { locator: locator.nth(chosen.position), position: chosen.position, scanned: chosen.scanned };
}

function createPicking(options) {
  return {
    async pick(spec, locator, where) {
      const startedAt = performance.now();
      try {
        return await options.guard(choosePick({ spec, locator, where, options }));
      } finally {
        options.pause(performance.now() - startedAt);
      }
    },
  };
}
`;
