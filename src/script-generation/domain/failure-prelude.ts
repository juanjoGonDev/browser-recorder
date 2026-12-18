// The part of the runtime that ends a replay on failure. Plain JavaScript
// inside a string, like the rest of the prelude: no backticks and no
// dollar-brace.
export const failurePrelude = String.raw`function createDeferred() {
  const deferred = {};
  deferred.promise = new Promise((resolve, reject) => {
    deferred.resolve = resolve;
    deferred.reject = reject;
  });
  // A failure may land before anyone awaits it; it is still reported on await.
  deferred.promise.catch(() => {});
  return deferred;
}

// Timers of waits that a failure abandons are cleared, so a run that failed
// ends now instead of when its longest pending offset would have come.
function createSleeper() {
  const timers = new Set();
  return {
    sleep(ms) {
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          timers.delete(timer);
          resolve();
        }, ms);
        timers.add(timer);
      });
    },
    cancelAll() {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    },
  };
}

// Only the known fields of a block leave the script, so a thrown object
// cannot forge a marker.
function blockMarkerOf(error, step, ms) {
  const block = error instanceof Error ? error.block : undefined;
  if (!block) return null;
  return {
    step,
    tab: block.tab,
    reason: block.reason,
    status: block.status,
    vendor: block.vendor,
    supportId: block.supportId,
    url: block.url,
    ms,
  };
}

// Only the first line of a message leaves the script: the rest of a Patchright
// error is a call log that quotes the page's markup and the values it was
// given, a typed password included.
// One failure per run: the first wins, reports at once (block before error),
// wakes every guarded wait, then captures evidence and closes the browser.
function createFailure(settings) {
  const { print, describeStep, elapsed, isOver, capture, close, release, markFailed, cancelTimers } = settings;
  const signal = createDeferred();
  let started = null;

  async function run(error) {
    const step = describeStep();
    const marker = blockMarkerOf(error, step, elapsed());
    if (marker) print('::block ' + JSON.stringify(marker));
    const message = error instanceof Error ? error.message : String(error);
    print('::error ' + (step ?? '-') + ' ' + JSON.stringify(message.split('\n')[0]));
    markFailed(error);
    signal.reject(error);
    cancelTimers?.();
    await capture().catch(() => {});
    await close().catch(() => {});
    release();
  }

  return {
    isFailed: () => started !== null,
    guard: (promise) => Promise.race([promise, signal.promise]),
    fail(error) {
      if (started === null && isOver()) return Promise.resolve();
      started ??= run(error);
      return started;
    },
  };
}
`;
