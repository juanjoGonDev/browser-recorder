// The loop at replay time: a condition is checked before every iteration and
// once after the last, and the body runs while it does not hold, a bounded
// number of times. Plain JavaScript inside a raw string, like every prelude:
// no backticks and no dollar-brace. Needs the condition and scan preludes.
export const repeatPrelude = String.raw`// Checking pauses the schedule clock, as a decision does: the time it takes is
// never charged to the steps after it.
const MAX_MANAGED_REPEAT_BODIES = 15;
const MIN_MANAGED_REPEAT_INTERVAL_MS = 60000;
const MANAGED_MAX_BODIES_ENV = 'BROWSER_RECORDER_MCP_MAX_REPEAT_BODIES';
const MANAGED_INTERVAL_ENV = 'BROWSER_RECORDER_MCP_MIN_REPEAT_INTERVAL_MS';
const MANAGED_PAUSE_ENV = 'BROWSER_RECORDER_MCP_PAUSE_ON_MATCH';

async function holdsUntil(spec, evaluate, options) {
  const startedAt = performance.now();
  try {
    return await options.guard(observeCondition(spec, evaluate, options));
  } finally {
    options.pause(performance.now() - startedAt);
  }
}

function exhausted(spec, options, maxIterations = spec.maxIterations) {
  options.setStep(spec.step);
  const times = maxIterations + ' times and the condition never held';
  if (spec.ifExhausted === 'continue') {
    options.print('::warn ' + JSON.stringify('Step ' + spec.step + ' repeated ' + times));
    return;
  }
  options.print('::none ' + spec.step + ' exhausted');
  throw new NotFoundError('Repeated ' + times);
}

function repeatLimit({ env, name, minimum, maximum, fallback }) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new ConditionError('Invalid managed replay repeat settings.');
  }
  return value;
}

function managedSettings(env) {
  return {
    maxBodies: repeatLimit({
      env,
      name: MANAGED_MAX_BODIES_ENV,
      minimum: 1,
      maximum: MAX_MANAGED_REPEAT_BODIES,
      fallback: null,
    }),
    minimumIntervalMs: repeatLimit({
      env,
      name: MANAGED_INTERVAL_ENV,
      minimum: MIN_MANAGED_REPEAT_INTERVAL_MS,
      maximum: 86400000,
      fallback: 0,
    }),
  };
}

async function waitForRepeatInterval(options, intervalMs, lastBodyEndedAt) {
  if (intervalMs === 0 || lastBodyEndedAt === null) return;
  const waitMs = intervalMs - (performance.now() - lastBodyEndedAt);
  if (waitMs <= 0) return;
  const startedAt = performance.now();
  await options.sleep(waitMs);
  options.pause(performance.now() - startedAt);
}

async function pauseOnMatch({ spec, iteration, options }) {
  if (iteration === 1) skipSteps(spec.body, options);
  if (options.env[MANAGED_PAUSE_ENV] !== '1') return;
  if (typeof options.pauseForHuman !== 'function') {
    throw new ConditionError('The managed replay cannot hand off control.');
  }
  options.setStep(spec.step);
  await options.pauseForHuman(spec.step);
}

function retryConditionFailed(spec, options) {
  options.setStep(spec.step);
  throw new ConditionError('The retry condition did not hold; stopped to avoid retrying an unexpected page.');
}

async function retryAllowsBody({ spec, evaluateRetry, iteration, options }) {
  if (evaluateRetry === undefined || evaluateRetry === null) return true;
  const retrySpec = { ...spec, windowMs: spec.retryWindowMs ?? 0 };
  if (await holdsUntil(retrySpec, evaluateRetry, options)) return true;
  if (options.env[MANAGED_PAUSE_ENV] === '1') {
    await pauseOnMatch({ spec, iteration, options });
    return false;
  }
  retryConditionFailed(spec, options);
}

function createRepeating(options) {
  const settings = managedSettings(options.env);
  let repeatBodies = 0;
  let lastBodyEndedAt = null;
  return {
    // Each iteration starts at the repeat's own recorded offset, so the body
    // waits its recorded pauses again instead of running at once.
    async repeat({ spec, evaluate, body, evaluateRetry }) {
      const [first, last] = spec.body;
      for (let iteration = 1; ; iteration += 1) {
        if (await holdsUntil(spec, evaluate, options)) {
          await pauseOnMatch({ spec, iteration, options });
          return;
        }
        if (iteration > spec.maxIterations) return exhausted(spec, options);
        if (settings.maxBodies !== null && repeatBodies >= settings.maxBodies) {
          return exhausted(spec, options, settings.maxBodies);
        }
        if (!(await retryAllowsBody({ spec, evaluateRetry, iteration, options })))
          return;
        await waitForRepeatInterval(
          options,
          settings.minimumIntervalMs,
          lastBodyEndedAt,
        );
        repeatBodies += 1;
        options.print('::iter ' + spec.step + ' ' + iteration + ' ' + first + ' ' + last);
        options.rewind(spec.startMs);
        await body();
        lastBodyEndedAt = performance.now();
      }
    },
  };
}
`;
