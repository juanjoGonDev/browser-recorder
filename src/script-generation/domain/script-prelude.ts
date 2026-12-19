// The runtime every generated script carries. It is plain JavaScript inside a
// string because the script must run with `node` alone and import nothing from
// this project. Keep it free of backticks and `${`: it is a raw template.
import { blockPrelude } from './block-prelude.ts';
import { conditionPrelude } from './condition-prelude.ts';
import { dialogPrelude } from './dialog-prelude.ts';
import { evidencePrelude } from './evidence-prelude.ts';
import { failurePrelude } from './failure-prelude.ts';
import { hoverPrelude } from './hover-prelude.ts';
import { inputBudgetPrelude } from './input-budget-prelude.ts';
import { inputPrelude } from './input-prelude.ts';
import { launchPrelude } from './launch-prelude.ts';
import { pointerPathPrelude } from './pointer-path-prelude.ts';
import { pointerPrelude } from './pointer-prelude.ts';
import { repeatPrelude } from './repeat-prelude.ts';
import { requestPrelude } from './request-prelude.ts';
import { scanPrelude } from './scan-prelude.ts';
import { scrollPrelude } from './scroll-prelude.ts';
import { settlePrelude } from './settle-prelude.ts';
import { tabsPrelude } from './tabs-prelude.ts';
import { timingPrelude } from './timing-prelude.ts';
import { typingPrelude } from './typing-prelude.ts';
import { typingRhythmPrelude } from './typing-rhythm-prelude.ts';
import { urlPrelude } from './url-prelude.ts';
import { wheelPlanPrelude } from './wheel-plan-prelude.ts';
import { wheelPrelude } from './wheel-prelude.ts';
import { wheelProbePrelude } from './wheel-probe-prelude.ts';
import { managedControlPrelude } from './managed-control-prelude.ts';

const imports = String.raw`import { existsSync, lstatSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

`;

const constants = String.raw`const ABORT_EXIT_CODE = 130;
const ABORT_SIGNALS = process.platform === 'win32' ? ['SIGINT', 'SIGTERM', 'SIGBREAK'] : ['SIGINT', 'SIGTERM'];
const DEFAULT_WAIT_MS = 10000;
`;

const runtime = String.raw`function createRuntime(context, options = {}) {
  const nextPageTimeoutMs = options.nextPageTimeoutMs ?? DEFAULT_WAIT_MS;
  const fileChooserTimeoutMs = options.fileChooserTimeoutMs ?? DEFAULT_WAIT_MS;
  const elementTimeoutMs = options.elementTimeoutMs ?? DEFAULT_WAIT_MS;
  const env = options.env ?? process.env;
  const sleeper = createSleeper();
  const sleep = options.sleep ?? sleeper.sleep;
  const timing = createTiming(env, sleep);
  const scrolling = createScrolling(context, { elementTimeoutMs });
  const filesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'files');
  const openedPages = [];
  const pageWaiters = [];
  const fileOutcomes = new Map();
  const skipped = new Set();
  let startedAt = performance.now();
  let currentStep = null;
  let isFinished = false;

  const elapsed = () => Math.round(performance.now() - startedAt);
  const print = (line) => process.stdout.write(line + '\n');
  const release = () => {
    isFinished = true;
    process.stdin.destroy();
  };
  const outcomeFor = (index) => {
    if (!fileOutcomes.has(index)) fileOutcomes.set(index, createDeferred());
    return fileOutcomes.get(index);
  };
  const tabs = createTabs(context);
  const failing = createFailure({
    print,
    describeStep: () => currentStep,
    elapsed,
    isOver: () => isFinished,
    capture: () => evidence.capture(),
    close: async () => options.close?.(),
    release,
    markFailed: (error) => {
      process.exitCode = error instanceof NotFoundError ? NOT_FOUND_EXIT_CODE : 1;
    },
    cancelTimers: sleeper.cancelAll,
  });
  const evidence = createEvidence(context, { tabs, runDir: env.BROWSER_RECORDER_RUN_DIR, print });
  const detection = createBlockDetection(context, {
    tabs,
    print,
    fail: failing.fail,
    isFailed: failing.isFailed,
    describeStep: () => currentStep,
    elapsed,
  });
  const requestLog = createRequestLog(context, { tabs, print, describeStep: () => currentStep, elapsed });
  const settling = createSettling(context, {
    ...options,
    sleep,
    print,
    describeStep: () => currentStep ?? '-',
    guard: failing.guard,
    isFailed: failing.isFailed,
  });
  const observing = {
    env, sleep, print, skipped, guard: failing.guard,
    pause: (ms) => { startedAt += ms; },
    // Each iteration of a loop starts again at the offset the repeat was recorded at.
    rewind: (offsetMs) => { startedAt = performance.now() - offsetMs; },
    setStep: (index) => { currentStep = index; },
    pauseForHuman: (step) => managedControl.pauseForHuman(step),
  };
  const conditions = createConditions(observing);
  const dialogs = createDialogs({ env, skipped, print, fail: failing.fail });
  const managedControl = createManagedControl({
    print,
    deliverDialog: (line) => dialogs.deliver(line),
  });
  const picking = createPicking(observing);
  const repeating = createRepeating(observing);
  const hovering = createHovering({
    timeoutMs: options.hoverTimeoutMs ?? HOVER_TIMEOUT_MS,
    print,
    describeStep: () => currentStep,
  });
  const input = composeInput({
    context,
    scrolling,
    timing,
    hovering,
    settling,
    failing,
    sleep,
    deadlineFor: (offsetMs) => startedAt + offsetMs,
  });

  async function pace(offsetMs, isFollowUp) {
    // Human pacing never reads the recorded offset.
    if (timing.isHuman) return timing.beforeStep({ isFollowUp });
    // A timer may fire a little early: sleep again rather than run the step
    // before its offset.
    let remaining = startedAt + offsetMs - performance.now();
    while (remaining > 0) {
      await sleep(remaining);
      remaining = startedAt + offsetMs - performance.now();
    }
  }

  // In recorded mode a plan leads inside the time the person had, after the
  // pending document check, so no motion starts on a block page.
  async function leadBefore(plan, offsetMs) {
    if (timing.isHuman) return;
    await failing.guard(detection.idle());
    await plan.lead(startedAt + offsetMs - LEAD_END_MARGIN_MS);
  }

  function handlePage(page) {
    const waiter = pageWaiters.shift();
    if (waiter) waiter(page);
    else openedPages.push(page);
  }

  async function chooseFiles(queue, chooser) {
    const next = nextLive(queue, skipped);
    if (!next) return;
    const outcome = outcomeFor(next.index);
    // A recorded name is data: it may only point inside the files directory.
    const missing = next.fileNames.find(
      (name) => path.basename(name) !== name || !existsSync(path.join(filesDir, name)),
    );
    if (missing !== undefined) {
      outcome.reject(new Error('Recorded file not found: files/' + missing));
      return;
    }
    try {
      await chooser.setFiles(next.fileNames.map((name) => path.join(filesDir, name)));
      outcome.resolve();
    } catch (error) {
      outcome.reject(error);
    }
  }

  return {
    scrollTo: scrolling.scrollTo,
    start() {
      startedAt = performance.now();
      context.on('page', handlePage);
      tabs.start();
      detection.start();
      requestLog.start();
      settling.start();
    },
    waitForNavigation: settling.waitForNavigation,
    async settle() {
      const result = await failing.guard(settling.settle());
      await failing.guard(detection.idle());
      return result;
    },
    // An input step leads before its marker: in recorded mode the approach, the
    // wheel or the typing runs inside the time the person had, and ends a
    // little before the offset. Human mode leads inside the step instead.
    async at(offsetMs, options = {}) {
      const { isFollowUp, isPassive, input: plan, page } = { isFollowUp: false, isPassive: false, input: null, page: null, ...options };
      const doesArm = !isFollowUp && !isPassive;
      // A step without a plan reaches its pause with no await in between, so a
      // failure that comes right after cancels the timer of that pause.
      if (plan !== null) plan.setArming(doesArm, page);
      if (plan !== null) await leadBefore(plan, offsetMs);
      await failing.guard(pace(offsetMs, isFollowUp));
      // No action runs on a page whose document is still being checked.
      await failing.guard(detection.idle());
      // A plan arms the wait for the navigation itself, right before its
      // first acting event; a step without one arms it from here.
      if (plan === null && doesArm) settling.arm(page);
    },
    click: input.click,
    dblclick: input.dblclick,
    check: input.check,
    hover: input.hover,
    select: input.select,
    fill: input.fill,
    scroll: input.scroll,
    drag: input.drag,
    mark(index) {
      currentStep = index;
      print('::step ' + index + ' ' + elapsed());
    },
    done() {
      print('::done ' + elapsed());
      release();
    },
    decide: conditions.decide,
    pick: picking.pick,
    repeat: repeating.repeat,
    // After a block the clock is at least its last recorded offset, never back.
    reach(endMs) {
      startedAt = Math.min(startedAt, performance.now() - endMs);
    },
    fail: failing.fail,
    nextPage() {
      const page = openedPages.shift();
      if (page) return Promise.resolve(page);
      const arrival = new Promise((resolve) => pageWaiters.push(resolve));
      return withTimeout(failing.guard(arrival), nextPageTimeoutMs, 'Timed out waiting for the new tab to open');
    },
    expectDialogs: dialogs.expect,
    expectFiles(page, entries) {
      const queue = [...entries];
      page.on('filechooser', (chooser) => chooseFiles(queue, chooser));
    },
    filesSet(index) {
      const message = 'Timed out waiting for the file chooser of step ' + index;
      return withTimeout(failing.guard(outcomeFor(index).promise), fileChooserTimeoutMs, message);
    },
    onAbort(handler) {
      let buffer = '';
      const abort = () => {
        if (isFinished) return;
        isFinished = true;
        Promise.resolve()
          .then(handler)
          .catch(() => {})
          .finally(() => process.exit(ABORT_EXIT_CODE));
      };
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split('\n');
        buffer = lines.pop();
        if (lines.some((line) => line.trim() === 'abort')) abort();
        else lines.forEach(managedControl.deliver);
      });
      process.stdin.on('end', abort);
      // Ctrl+C reaches this process as well as the parent: close the same way.
      for (const name of ABORT_SIGNALS) process.on(name, abort);
    },
  };
}
`;

export const scriptPrelude = `${imports}${constants}${launchPrelude}
${timingPrelude}
${scrollPrelude}
${settlePrelude}
${hoverPrelude}
${inputBudgetPrelude}
${pointerPathPrelude}
${typingRhythmPrelude}
${wheelPlanPrelude}
${wheelProbePrelude}
${pointerPrelude}
${typingPrelude}
${wheelPrelude}
${inputPrelude}
${urlPrelude}
${tabsPrelude}
${failurePrelude}
${evidencePrelude}
${requestPrelude}
${blockPrelude}
${conditionPrelude}
${dialogPrelude}
${scanPrelude}
${repeatPrelude}
${managedControlPrelude}
${runtime}`;
