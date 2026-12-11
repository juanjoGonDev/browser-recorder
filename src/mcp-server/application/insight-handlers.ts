import { EDITING_GUIDE } from '../domain/editing-guide.ts';
import type {
  InspectRequest,
  PageInspection,
} from './ports/page-inspection.ts';
import type { RecorderTools } from './ports/recorder-tools.ts';
import { ToolFailure, messageOf, type HandledCall } from './tool-failure.ts';

export function editingGuideCall(): HandledCall {
  return { structured: { guide: EDITING_GUIDE }, summary: 'editing guide' };
}

export async function recordingViewCall(
  tools: Pick<RecorderTools, 'viewRecording'>,
  slug: string,
): Promise<HandledCall> {
  const view = await tools.viewRecording(slug).catch((error: unknown) => {
    throw new ToolFailure(messageOf(error), `${slug}: unreadable`);
  });
  return { structured: { ...view }, summary: `${slug}: full view` };
}

function inspectionWords(inspection: PageInspection): string {
  const step = String(inspection.step);
  return inspection.isReached
    ? `step ${step} reached`
    : `step ${step} not reached (${inspection.reason})`;
}

export async function inspectionCall(
  tools: Pick<RecorderTools, 'inspectPage'>,
  slug: string,
  request: InspectRequest,
): Promise<HandledCall> {
  const inspection = await tools
    .inspectPage(slug, request)
    .catch((error: unknown) => {
      throw new ToolFailure(messageOf(error), `${slug}: could not start`);
    });
  return {
    structured: { ...inspection },
    summary: `${slug}: ${inspectionWords(inspection)}`,
  };
}
