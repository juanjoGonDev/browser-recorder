// The part of the runtime that answers native dialogs. Plain JavaScript inside
// a string, like the rest of the prelude: no backticks and no dollar-brace.
export const dialogPrelude = String.raw`const DIALOG_ASK_ENV = 'BROWSER_RECORDER_ASK_DIALOGS';
const DIALOG_TEXT_LIMIT = 200;
const DIALOG_LINE = /^dialog (\d+) (.*)$/u;

// The dialog is numbered by what the page received, moved up once for each
// entry of a skipped step that is not above it.
function dialogNumber(seen, entries, skipped) {
  const gone = entries
    .filter((entry) => skipped.has(entry.index))
    .map((entry) => entry.ordinal)
    .sort((a, b) => a - b);
  let number = seen;
  for (const ordinal of gone) {
    if (ordinal <= number) number += 1;
  }
  return number;
}

async function applyDialogAnswer(dialog, answer) {
  if (answer.action === 'accept') await dialog.accept(answer.promptText ?? undefined);
  else await dialog.dismiss();
}

// Asks the parent one dialog at a time: the next ask waits for the last answer.
function createAsker(print) {
  const waiting = new Map();
  let nextId = 1;
  let last = Promise.resolve();

  function send(request) {
    const id = nextId;
    nextId += 1;
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      print('::dialog ' + id + ' ' + JSON.stringify(request));
    });
  }

  return {
    ask(request) {
      last = last.then(() => send(request));
      return last;
    },
    // One stdin line from the parent: false when it is not an answer we wait for.
    deliver(line) {
      const match = DIALOG_LINE.exec(line.trim());
      const resolve = match && waiting.get(Number(match[1]));
      if (!resolve) return false;
      let reply;
      try {
        reply = JSON.parse(match[2]);
      } catch {
        return false;
      }
      waiting.delete(Number(match[1]));
      resolve({
        action: reply.action === 'accept' ? 'accept' : 'dismiss',
        promptText: typeof reply.promptText === 'string' ? reply.promptText : null,
      });
      return true;
    },
  };
}

function noAnswerError(request, number) {
  const text = request.message.slice(0, DIALOG_TEXT_LIMIT);
  return new Error('The ' + request.dialogType + ' dialog "' + text + '" (number ' + number + ' on its tab) has no recorded answer. Replay it from the terminal or the TUI to answer it, or record the answer.');
}

function createDialogs(options) {
  const { env, skipped, print, fail } = options;
  const canAsk = env[DIALOG_ASK_ENV] === '1';
  const asker = createAsker(print);

  async function unanswered(dialog, number) {
    const request = {
      dialogType: dialog.type(),
      message: dialog.message(),
      defaultValue: dialog.defaultValue(),
    };
    if (canAsk) return applyDialogAnswer(dialog, await asker.ask(request));
    await dialog.dismiss().catch(() => {});
    return fail(noAnswerError(request, number));
  }

  async function answer(state, dialog) {
    state.seen += 1;
    const number = dialogNumber(state.seen, state.entries, skipped);
    const entry = state.entries.find((each) => each.ordinal === number && !skipped.has(each.index));
    if (entry && entry.action !== null) return applyDialogAnswer(dialog, entry);
    return unanswered(dialog, number);
  }

  return {
    expect(page, entries) {
      const state = { entries, seen: 0 };
      page.on('dialog', (dialog) => answer(state, dialog).catch((error) => fail(error)));
    },
    deliver: asker.deliver,
  };
}
`;
