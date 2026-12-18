// The loop at replay time: a condition is checked before every iteration and
// once after the last, and the body runs while it does not hold, a bounded
// number of times. Plain JavaScript inside a raw string, like every prelude:
// no backticks and no dollar-brace. Needs the condition and scan preludes.
export const repeatPrelude = String.raw`// Checking pauses the schedule clock, as a decision does: the time it takes is
// never charged to the steps after it.
async function holdsUntil(spec, evaluate, options) {
  const startedAt = performance.now();
  try {
    return await options.guard(observeCondition(spec, evaluate, options));
  } finally {
    options.pause(performance.now() - startedAt);
  }
}

function exhausted(spec, options) {
  options.setStep(spec.step);
  const times = spec.maxIterations + ' times and the condition never held';
  if (spec.ifExhausted === 'continue') {
    options.print('::warn ' + JSON.stringify('Step ' + spec.step + ' repeated ' + times));
    return;
  }
  options.print('::none ' + spec.step + ' exhausted');
  throw new NotFoundError('Repeated ' + times);
}

function createRepeating(options) {
  return {
    // Each iteration starts at the repeat's own recorded offset, so the body
    // waits its recorded pauses again instead of running at once.
    async repeat(spec, evaluate, body) {
      const [first, last] = spec.body;
      for (let iteration = 1; ; iteration += 1) {
        if (await holdsUntil(spec, evaluate, options)) {
          if (iteration === 1) skipSteps([first, last], options);
          return;
        }
        if (iteration > spec.maxIterations) return exhausted(spec, options);
        options.print('::iter ' + spec.step + ' ' + iteration + ' ' + first + ' ' + last);
        options.rewind(spec.startMs);
        await body();
      }
    },
  };
}
`;
