import { formatResults } from '../cli/domain/format-results.ts';
import { buildRunLog } from '../replay-run-log/domain/build-run-log.ts';
import type { RunLog } from '../replay-run-log/domain/run-log.ts';
import { generateScript } from '../script-generation/domain/generate-script.ts';
import type { Recording } from '../shared/domain/recording.ts';
import { flattenSteps } from '../shared/domain/recording-event.ts';
import { RECORDED_TIMING } from '../shared/domain/replay-timing.ts';
import type { InspectLaunch } from './inspect-launch.ts';
import type { LaunchedReplay } from './launch-replay.ts';
import { logInput } from './mcp-describe.ts';
import { settled } from './mcp-one-shot-replay.ts';
import { toFinishedRun } from './run-log-wiring.ts';

/** The recording cut after the top-level step that holds `index`. */
function upTo(recording: Recording, index: number): Recording {
  let seen = 0;
  const last = recording.events.findIndex((event) => {
    seen += flattenSteps([event]).length;
    return seen > index;
  });
  return { ...recording, events: recording.events.slice(0, last + 1) };
}

function previewLine(log: RunLog, name: string): string {
  const result = log.results?.find((each) => each.name === name);
  if (result === undefined) {
    return `${name}: not reached. ${log.error?.message ?? ''}`.trim();
  }
  return `${result.status}: ${formatResults([result])[1]?.trim() ?? ''}`;
}

export async function previewResult(
  inspect: (run: InspectLaunch) => Promise<LaunchedReplay>,
  { recording, index }: { recording: Recording; index: number },
  signal: AbortSignal,
): Promise<string> {
  const step = flattenSteps(recording.events)[index];
  if (step?.kind !== 'assert' && step?.kind !== 'extract') {
    throw new Error('Select an assert or an extract to preview it.');
  }
  const cut = upTo(recording, index);
  const run: InspectLaunch = {
    slug: recording.slug,
    recording: cut,
    script: generateScript(cut),
    options: { timing: RECORDED_TIMING, isHeadless: true },
  };
  const progress = await inspect(run)
    .then((launched) => settled(launched, signal))
    .catch((error: unknown) => {
      if (!signal.aborted) throw error;
      return null;
    });
  if (progress === null || signal.aborted) {
    throw new Error('Preview cancelled.');
  }
  const finished = toFinishedRun(progress, {
    recording: cut,
    timing: RECORDED_TIMING,
  });
  return previewLine(buildRunLog(logInput(cut, finished)), step.name);
}

export interface PreviewRuns {
  run(
    recording: Recording,
    index: number,
    signal: AbortSignal,
  ): Promise<string>;
  /** Cancels what runs and settles once every browser and file is gone. */
  stop(): Promise<void>;
}

export function createPreviewRuns(
  inspect: (run: InspectLaunch, signal: AbortSignal) => Promise<LaunchedReplay>,
): PreviewRuns {
  const running = new Map<Promise<string>, AbortController>();
  return {
    run: (recording, index, signal) => {
      const closing = new AbortController();
      const either = AbortSignal.any([signal, closing.signal]);
      const launch = (run: InspectLaunch) => inspect(run, either);
      const done = previewResult(launch, { recording, index }, either);
      running.set(done, closing);
      const forget = () => running.delete(done);
      void done.then(forget, forget);
      return done;
    },
    stop: async () => {
      for (const closing of running.values()) closing.abort();
      await Promise.allSettled(running.keys());
    },
  };
}
