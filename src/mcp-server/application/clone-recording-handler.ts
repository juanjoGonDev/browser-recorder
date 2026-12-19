import type { RecorderTools } from './ports/recorder-tools.ts';
import { ToolFailure, messageOf, type HandledCall } from './tool-failure.ts';

export async function cloneRecordingCall(
  tools: Pick<RecorderTools, 'cloneRecording'>,
  slug: string,
  name: string,
): Promise<HandledCall> {
  const clone = await tools
    .cloneRecording(slug, name)
    .catch((error: unknown) => {
      throw new ToolFailure(messageOf(error), 'recording clone failed');
    });
  return { structured: { ...clone }, summary: `${clone.slug}: cloned` };
}
