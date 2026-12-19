// The part of the runtime that notes requests that failed or answered with an
// error status. Plain JavaScript inside a string, like the rest of the
// prelude: no backticks and no dollar-brace. Read from Patchright events in
// Node; nothing runs in the page.
export const requestPrelude = String.raw`const FIRST_ERROR_STATUS = 400;
const FAILURE_TEXT_FORMAT = /^[A-Za-z0-9_:. -]{1,64}$/u;
const UNNAMED_FAILURE = 'failed';

// Chromium's error text is a fixed vocabulary; anything else is not trusted.
function failureWordOf(request) {
  const text = request.failure()?.errorText ?? '';
  return FAILURE_TEXT_FORMAT.test(text) ? text : UNNAMED_FAILURE;
}

function createRequestLog(context, settings) {
  const { tabs, print, describeStep, elapsed } = settings;

  function note(request, status, failure) {
    let tab;
    try {
      tab = tabs.of(request.frame().page());
    } catch {
      return;
    }
    print('::request ' + JSON.stringify({
      step: describeStep(),
      tab,
      status,
      failure,
      type: request.resourceType(),
      method: request.method(),
      url: reduceUrl(request.url()),
      ms: elapsed(),
    }));
  }

  // Noting a request is only a record: it may never break the replay.
  const safely = (action) => (subject) => {
    try {
      action(subject);
    } catch {
      // The record skips what it cannot read.
    }
  };

  return {
    start() {
      context.on('requestfailed', safely((request) => note(request, null, failureWordOf(request))));
      context.on('response', safely((response) => {
        if (response.status() >= FIRST_ERROR_STATUS) note(response.request(), response.status(), null);
      }));
    },
  };
}
`;
