import { describe, expect, it, vi } from 'vitest';

import {
  undoCall,
  updateCall,
  validateCall,
} from '../../../src/mcp-server/application/editing-handlers.ts';
import type {
  RecordingEditor,
  UndoResult,
  UpdateResult,
  ValidationResult,
} from '../../../src/mcp-server/application/ports/recording-editor.ts';
import { ToolFailure } from '../../../src/mcp-server/application/tool-failure.ts';

const PROPOSAL = { revision: 'r1', events: [], inputs: [] };
const DIFF = { lines: ['+ 2 reload'], changed: 3 };
const PROBLEMS = [
  { path: 'events[1].script', message: 'is not a known field of a click step' },
  {
    path: 'events[2].url',
    message: 'must be a URL; only http and https are allowed',
  },
];

const editor = (over: Partial<RecordingEditor> = {}): RecordingEditor => ({
  validate: () => Promise.reject(new Error('unused')),
  update: () => Promise.reject(new Error('unused')),
  undo: () => Promise.reject(new Error('unused')),
  ...over,
});

const checked = (isValid: boolean): ValidationResult => ({
  kind: 'checked',
  isValid,
  revision: 'r1',
  problems: isValid ? [] : PROBLEMS,
  warnings: ['the masked value of step 3 is no longer used'],
  diff: DIFF,
});

async function failureOf(call: Promise<unknown>): Promise<ToolFailure> {
  const error = await call.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ToolFailure);
  return error as ToolFailure;
}

describe('src/mcp-server/application/editing-handlers.ts', () => {
  describe('validateCall', () => {
    it('answers a valid proposal with its diff and a summary', async () => {
      const validate = vi.fn(() => Promise.resolve(checked(true)));

      const handled = await validateCall(
        editor({ validate }),
        'book',
        PROPOSAL,
      );

      expect(validate).toHaveBeenCalledWith('book', PROPOSAL);
      expect(handled).toStrictEqual({
        structured: {
          isValid: true,
          revision: 'r1',
          problems: [],
          warnings: ['the masked value of step 3 is no longer used'],
          diff: DIFF,
        },
        summary: 'book: valid',
      });
    });

    it('answers an invalid proposal as a successful call that says so', async () => {
      const handled = await validateCall(
        editor({ validate: () => Promise.resolve(checked(false)) }),
        'book',
        PROPOSAL,
      );

      expect(handled.structured).toMatchObject({
        isValid: false,
        problems: PROBLEMS,
      });
      expect(handled.summary).toBe('book: invalid, 2 problems');
    });

    it('refuses a stale revision as a tool error with the current one', async () => {
      const failure = await failureOf(
        validateCall(
          editor({
            validate: () => Promise.resolve({ kind: 'stale', revision: 'r9' }),
          }),
          'book',
          PROPOSAL,
        ),
      );

      expect(failure.summary).toBe('book: stale');
      expect(failure.message).toMatch(/r9/u);
      expect(failure.details).toStrictEqual({ isStale: true, revision: 'r9' });
    });

    it('passes the safe message of a failed check on and logs only the recording', async () => {
      const failure = await failureOf(
        validateCall(
          editor({
            validate: () => Promise.reject(new Error('The lock is busy')),
          }),
          'book',
          PROPOSAL,
        ),
      );

      expect(failure.message).toBe('The lock is busy');
      expect(failure.summary).toBe('book: could not be checked');
    });
  });

  describe('updateCall', () => {
    const author = { ...PROPOSAL, client: 'claude-code', note: 'adapt' };

    it('answers an update with the new revision, warnings and diff', async () => {
      const update = vi.fn((): Promise<UpdateResult> =>
        Promise.resolve({
          kind: 'updated',
          revision: 'r2',
          warnings: [],
          diff: DIFF,
        }),
      );

      const handled = await updateCall(editor({ update }), 'book', author);

      expect(update).toHaveBeenCalledWith('book', author);
      expect(handled).toStrictEqual({
        structured: { revision: 'r2', warnings: [], diff: DIFF },
        summary: 'book: updated, 3 changed',
      });
    });

    it('refuses an invalid proposal as a tool error that carries the problems', async () => {
      const failure = await failureOf(
        updateCall(
          editor({
            update: () =>
              Promise.resolve({
                kind: 'invalid',
                revision: 'r1',
                problems: PROBLEMS,
                warnings: [],
              }),
          }),
          'book',
          author,
        ),
      );

      expect(failure.summary).toBe('book: invalid, 2 problems');
      expect(failure.message).toMatch(/events\[1\]\.script/u);
      expect(failure.message).toMatch(/Nothing was written/u);
      expect(failure.details).toStrictEqual({
        isValid: false,
        revision: 'r1',
        problems: PROBLEMS,
        warnings: [],
      });
    });

    it('refuses a stale revision with the current one and writes nothing', async () => {
      const failure = await failureOf(
        updateCall(
          editor({
            update: () => Promise.resolve({ kind: 'stale', revision: 'r9' }),
          }),
          'book',
          author,
        ),
      );

      expect(failure.summary).toBe('book: stale');
      expect(failure.details).toStrictEqual({ isStale: true, revision: 'r9' });
    });

    it('reports a failed write without its cause in the summary', async () => {
      const failure = await failureOf(
        updateCall(
          editor({ update: () => Promise.reject(new Error('disk full')) }),
          'book',
          author,
        ),
      );

      expect(failure.summary).toBe('book: could not be updated');
    });
  });

  describe('undoCall', () => {
    it('answers an undo with the new revision and diff', async () => {
      const undo = vi.fn((): Promise<UndoResult> =>
        Promise.resolve({ kind: 'undone', revision: 'r3', diff: DIFF }),
      );

      const handled = await undoCall(editor({ undo }), 'book', 'claude-code');

      expect(undo).toHaveBeenCalledWith('book', 'claude-code');
      expect(handled).toStrictEqual({
        structured: { revision: 'r3', diff: DIFF },
        summary: 'book: undone',
      });
    });

    it.each([
      ['nothing-to-undo', /no change by this client/u],
      ['changed-since', /changed after/u],
      ['not-yours', /not made by this client/u],
    ] as const)('refuses %s and points to the TUI', async (reason, message) => {
      const failure = await failureOf(
        undoCall(
          editor({ undo: () => Promise.resolve({ kind: 'refused', reason }) }),
          'book',
          'claude-code',
        ),
      );

      expect(failure.message).toMatch(message);
      expect(failure.message).toMatch(/restore any version in the TUI/u);
      expect(failure.summary).toBe('book: undo refused');
    });
  });
});
