import type { Recording } from '../../shared/domain/recording.ts';
import { resultSteps } from '../../shared/domain/recording-event.ts';
import type { DeclaredResult, RecordingSummary } from './recording-summary.ts';

function declaredResults(recording: Recording): readonly DeclaredResult[] {
  return resultSteps(recording.events).map((step) => ({
    name: step.name,
    kind: step.kind,
    type: step.kind === 'assert' ? 'boolean' : step.type,
  }));
}

export function summarizeRecording(recording: Recording): RecordingSummary {
  return {
    slug: recording.slug,
    name: recording.name,
    startUrl: recording.startUrl,
    createdAt: recording.createdAt,
    durationMs: recording.durationMs,
    stepCount: recording.events.length,
    browser: recording.browser,
    ...(declaredResults(recording).length === 0
      ? {}
      : { results: declaredResults(recording) }),
    ...(recording.certificate === undefined
      ? {}
      : {
          certificateId: recording.certificate.id,
          certificateOrigins: recording.certificate.origins,
        }),
  };
}
