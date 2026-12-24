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
  recording: Recording,
  index: number,
): Promise<string> {
  const step = flattenSteps(recording.events)[index];
  if (step?.kind !== 'assert' && step?.kind !== 'extract') {
    throw new Error('Select an assert or an extract to preview it.');
  }
  const cut = upTo(recording, index);
  const launched = await inspect({
    slug: recording.slug,
    recording: cut,
    script: generateScript(cut),
    options: { timing: RECORDED_TIMING, isHeadless: true },
  });
  const progress = await launched.live.finished;
  await launched.released;
  const finished = toFinishedRun(progress, {
    recording: cut,
    timing: RECORDED_TIMING,
  });
  return previewLine(buildRunLog(logInput(cut, finished)), step.name);
}
