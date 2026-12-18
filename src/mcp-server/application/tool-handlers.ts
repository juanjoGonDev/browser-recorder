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
import { ManagedReplayHandlers } from './managed-replay-handlers.ts';
import { cloneRecordingCall } from './clone-recording-handler.ts';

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

type RecordingArguments = Extract<
  ToolArguments,
  { readonly recording: string }
>;
type StandardRecordingArguments = Exclude<
  RecordingArguments,
  { readonly tool: 'clone_recording' | 'start_managed_replay' }
>;
type EditableRecordingArguments = Extract<
  StandardRecordingArguments,
  {
    readonly tool:
      'undo_last_change' | 'validate_recording' | 'update_recording';
  }
>;

interface RecordingContext {
  readonly slug: string;
  readonly signal: AbortSignal;
  readonly caller: string;
}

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
  private readonly managed: ManagedReplayHandlers;
  private isReplaying = false;

  constructor(tools: RecorderTools, editor: RecordingEditor) {
    this.tools = tools;
    this.editor = editor;
    this.managed = new ManagedReplayHandlers(tools);
  }

  async run(
    args: ToolArguments,
    signal: AbortSignal,
    caller: string,
  ): Promise<HandledCall> {
    if (args.tool === 'list_recordings') return this.list();
    if (args.tool === 'get_editing_guide') return editingGuideCall();
    if ('sessionId' in args) return this.managed.runSession(args);
    if (!('recording' in args)) {
      throw new ToolFailure(
        'The tool arguments are invalid.',
        'invalid arguments',
      );
    }
    return this.recordingTool(args, signal, caller);
  }

  private async recordingTool(
    args: RecordingArguments,
    signal: AbortSignal,
    caller: string,
  ): Promise<HandledCall> {
    const slug = await this.resolve(args.recording);
    const context = { slug, signal, caller };
    if (args.tool === 'clone_recording') {
      return cloneRecordingCall(this.tools, slug, args.name);
    }
    if (args.tool === 'start_managed_replay') {
      return this.startManagedReplay(slug, args, signal);
    }
    return this.standardRecordingTool(args, context);
  }

  private standardRecordingTool(
    args: StandardRecordingArguments,
    context: RecordingContext,
  ): Promise<HandledCall> {
    switch (args.tool) {
      case 'describe_recording':
        return this.describe(context.slug);
      case 'get_last_run':
        return this.lastRun(context.slug);
      case 'undo_last_change':
      case 'validate_recording':
      case 'update_recording':
        return this.editRecording(args, context);
      case 'get_recording':
        return recordingViewCall(this.tools, context.slug);
      case 'inspect_page':
        return this.inspect(context.slug, args, context.signal);
      case 'replay_recording':
        return this.replay(context.slug, {
          isHeadless: args.isHeadless,
          timing: args.timing,
          inputs: args.inputs,
          signal: context.signal,
        });
    }
  }

  private editRecording(
    args: EditableRecordingArguments,
    context: Pick<RecordingContext, 'slug' | 'caller'>,
  ): Promise<HandledCall> {
    switch (args.tool) {
      case 'undo_last_change':
        return undoCall(this.editor, context.slug, context.caller);
      case 'validate_recording':
        return validateCall(this.editor, context.slug, {
          revision: args.revision,
          events: args.events,
          inputs: args.inputs,
        });
      case 'update_recording':
        return updateCall(this.editor, context.slug, {
          revision: args.revision,
          events: args.events,
          inputs: args.inputs,
          client: context.caller,
          note: args.note,
        });
    }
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

  private startManagedReplay(
    slug: string,
    args: Extract<ToolArguments, { tool: 'start_managed_replay' }>,
    signal: AbortSignal,
  ): Promise<HandledCall> {
    return this.exclusive(async () => {
      await this.managed.ensureNoActiveSession();
      return this.managed.start(slug, args, signal);
    });
  }

  private inspect(
    slug: string,
    args: Extract<ToolArguments, { readonly tool: 'inspect_page' }>,
    signal: AbortSignal,
  ): Promise<HandledCall> {
    return this.exclusive(async () => {
      await this.managed.ensureNoActiveSession();
      const { stopBefore, timing, inputs, scope } = args;
      return inspectionCall(this.tools, slug, {
        stopBefore,
        timing,
        inputs,
        scope,
        signal,
      });
    });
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
      await this.managed.ensureNoActiveSession();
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
