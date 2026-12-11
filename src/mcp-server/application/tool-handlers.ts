import type { ToolArguments } from '../domain/tool-arguments.ts';
import { undoCall, updateCall, validateCall } from './editing-handlers.ts';
import {
  editingGuideCall,
  inspectionCall,
  recordingViewCall,
} from './insight-handlers.ts';
import { ToolFailure, messageOf, type HandledCall } from './tool-failure.ts';
import type {
  RecorderTools,
  ReplayRequest,
  RunSummary,
} from './ports/recorder-tools.ts';
import type { RecordingEditor } from './ports/recording-editor.ts';
import type { StepView } from './ports/step-view.ts';

export interface ToolHandlers {
  /**
   * Rejects with a `ToolFailure` the caller shows as a tool error. `caller` is
   * the name of the client, which an edit puts in the recording's history.
   */
  run(
    args: ToolArguments,
    signal: AbortSignal,
    caller: string,
  ): Promise<HandledCall>;
}

type RunErrorCode =
  | 'step-failed'
  | 'blocked'
  | 'replay-failed'
  | 'cancelled'
  | 'none-found'
  | 'exhausted';

const RUN_RESULT_VERSION = 1;
const CANCELLED_MESSAGE = 'The replay was cancelled.';
const FAILED_MESSAGE = 'The replay failed.';
const BUSY_MESSAGE =
  'A replay is already running in this server process; wait for it to finish.';

function errorCode(summary: RunSummary): RunErrorCode {
  if (summary.outcome === 'cancelled') return 'cancelled';
  if (summary.isBlocked) return 'blocked';
  if (summary.notFound !== null) return summary.notFound;
  return summary.failedStep === null ? 'replay-failed' : 'step-failed';
}

function runError(summary: RunSummary) {
  if (summary.outcome === 'succeeded') return null;
  const fallback =
    summary.outcome === 'cancelled' ? CANCELLED_MESSAGE : FAILED_MESSAGE;
  return {
    code: errorCode(summary),
    message: summary.errorMessage ?? fallback,
    step: summary.failedStep,
  };
}

/** The proposal's shared run result, version 1: no outputs are declared yet. */
function runResult(summary: RunSummary): Readonly<Record<string, unknown>> {
  const isSuccess = summary.outcome === 'succeeded';
  return {
    schemaVersion: RUN_RESULT_VERSION,
    runId: summary.runId,
    slug: summary.slug,
    name: summary.name,
    status: summary.outcome,
    startedAt: summary.startedAt,
    durationMs: summary.durationMs,
    output: isSuccess ? {} : null,
    warnings: summary.warnings,
    error: runError(summary),
    runFolder: summary.runFolder,
    inputs: summary.inputs,
    steps: summary.steps,
    skippedSteps: summary.skippedSteps,
  };
}

function stepNumber(step: StepView | null): string {
  return step === null ? '' : ` at step ${String(step.index + 1)}`;
}

function runWords(summary: RunSummary): string {
  return summary.outcome === 'failed'
    ? `failed${stepNumber(summary.failedStep)}`
    : summary.outcome;
}

function plural(count: number, word: string): string {
  return `${String(count)} ${word}${count === 1 ? '' : 's'}`;
}

/** How many inputs a call carried; never their names or values. */
function inputsNote(request: ReplayRequest): string {
  const count = Object.keys(request.inputs).length;
  return count === 0 ? '' : `, ${plural(count, 'input')}`;
}

export function createToolHandlers(
  tools: RecorderTools,
  editor: RecordingEditor,
): ToolHandlers {
  return new RecorderToolHandlers(tools, editor);
}

class RecorderToolHandlers implements ToolHandlers {
  private readonly tools: RecorderTools;
  private readonly editor: RecordingEditor;
  private isReplaying = false;

  constructor(tools: RecorderTools, editor: RecordingEditor) {
    this.tools = tools;
    this.editor = editor;
  }

  async run(
    args: ToolArguments,
    signal: AbortSignal,
    caller: string,
  ): Promise<HandledCall> {
    if (args.tool === 'list_recordings') return this.list();
    if (args.tool === 'get_editing_guide') return editingGuideCall();
    const slug = await this.resolve(args.recording);
    if (args.tool === 'describe_recording') return this.describe(slug);
    if (args.tool === 'get_last_run') return this.lastRun(slug);
    if (args.tool === 'undo_last_change') {
      return undoCall(this.editor, slug, caller);
    }
    if (args.tool === 'validate_recording') {
      const { revision, events, inputs } = args;
      return validateCall(this.editor, slug, { revision, events, inputs });
    }
    if (args.tool === 'update_recording') {
      const { revision, events, inputs, note } = args;
      const proposal = { revision, events, inputs, client: caller, note };
      return updateCall(this.editor, slug, proposal);
    }
    if (args.tool === 'get_recording')
      return recordingViewCall(this.tools, slug);
    if (args.tool === 'inspect_page') {
      const { stopBefore, timing, inputs, scope } = args;
      return this.exclusive(() =>
        inspectionCall(this.tools, slug, {
          stopBefore,
          timing,
          inputs,
          scope,
          signal,
        }),
      );
    }
    const { isHeadless, timing, inputs } = args;
    return this.replay(slug, { isHeadless, timing, inputs, signal });
  }

  private async list(): Promise<HandledCall> {
    const recordings = await this.tools.listRecordings();
    return {
      structured: { recordings },
      summary: plural(recordings.length, 'recording'),
    };
  }

  /** The query is echoed to the client, which sent it, and never logged. */
  private async resolve(query: string): Promise<string> {
    const lookup = await this.tools.findRecording(query);
    if (lookup.kind === 'found') return lookup.slug;
    if (lookup.kind === 'ambiguous') {
      throw new ToolFailure(
        `"${query}" matches more than one recording; use one of these slugs: ${lookup.slugs.join(', ')}.`,
        'ambiguous recording',
      );
    }
    throw new ToolFailure(
      `No recording matches "${query}". Call list_recordings to see the names and slugs.`,
      'unknown recording',
    );
  }

  private async describe(slug: string): Promise<HandledCall> {
    const description = await this.tools
      .describeRecording(slug)
      .catch((error: unknown) => {
        throw new ToolFailure(messageOf(error), `${slug}: unreadable`);
      });
    return { structured: { ...description }, summary: slug };
  }

  private async lastRun(slug: string): Promise<HandledCall> {
    const summary = await this.tools.lastRun(slug);
    if (summary === null) {
      return { structured: { run: null }, summary: `${slug}: no run` };
    }
    return {
      structured: { run: runResult(summary) },
      summary: `${slug}: last run ${runWords(summary)}`,
    };
  }

  /** One replay or inspection at a time: they share the browser and the site. */
  private async exclusive(
    run: () => Promise<HandledCall>,
  ): Promise<HandledCall> {
    if (this.isReplaying) {
      throw new ToolFailure(BUSY_MESSAGE, 'replay already running');
    }
    this.isReplaying = true;
    try {
      return await run();
    } finally {
      this.isReplaying = false;
    }
  }

  private replay(slug: string, request: ReplayRequest): Promise<HandledCall> {
    return this.exclusive(async () => {
      const summary = await this.tools
        .replay(slug, request)
        .catch((error: unknown) => {
          throw new ToolFailure(
            messageOf(error),
            `${slug}: could not start${inputsNote(request)}`,
          );
        });
      return {
        structured: runResult(summary),
        summary: `${slug}: ${runWords(summary)}${inputsNote(request)}`,
      };
    });
  }
}
