import { describe, expect, it } from 'vitest';

import { EDITING_GUIDE } from '../../../src/mcp-server/domain/editing-guide.ts';
import { DATE_FORMATS } from '../../../src/shared/domain/condition.ts';
import { STEP_KINDS } from '../../support/step-kinds.ts';

describe('src/mcp-server/domain/editing-guide.ts', () => {
  it('shows an example of every kind of step', () => {
    for (const kind of STEP_KINDS) {
      expect(EDITING_GUIDE, kind).toContain(`"kind": "${kind}"`);
    }
  });

  it('says how a dialog is numbered and what happens without an answer', () => {
    expect(EDITING_GUIDE).toContain('"ordinal": 1');
    expect(EDITING_GUIDE).toContain('"action": null');
    expect(EDITING_GUIDE).toMatch(/fails the replay.*dialog/su);
  });

  it('documents every date format, the day grammar and the not-found limits', () => {
    for (const format of DATE_FORMATS) {
      expect(EDITING_GUIDE, format).toContain(format);
    }
    for (const word of [
      'today',
      '+N',
      'pick-first',
      'repeat',
      'maxIterations',
      'ifNone',
      'ifExhausted',
      'none-found',
      'exhausted',
    ]) {
      expect(EDITING_GUIDE, word).toContain(word);
    }
  });

  it('explains masked placeholders, revisions and the inspect-then-edit workflow', () => {
    expect(EDITING_GUIDE).toContain('{ "masked"');
    expect(EDITING_GUIDE).toContain('revision');
    for (const tool of [
      'describe_recording',
      'get_recording',
      'inspect_page',
      'replay_recording',
    ]) {
      expect(EDITING_GUIDE, tool).toContain(tool);
    }
  });

  it('teaches the edit loop and its rules', () => {
    for (const word of [
      'validate_recording',
      'update_recording',
      'undo_last_change',
      'stale',
      'no longer used',
      'same site',
      'offsetMs',
      'warning',
    ]) {
      expect(EDITING_GUIDE, word).toContain(word);
    }
    expect(EDITING_GUIDE).not.toContain('not available yet');
  });

  it('teaches the locator practice for lists and calendars', () => {
    expect(EDITING_GUIDE).toMatch(/test id/iu);
    expect(EDITING_GUIDE).toMatch(/never rely on `nth`/iu);
    expect(EDITING_GUIDE).toMatch(/group locator/u);
  });

  it('is a guide of a sensible size', () => {
    expect(EDITING_GUIDE.length).toBeGreaterThan(6000);
    expect(EDITING_GUIDE.length).toBeLessThan(24_000);
  });
});
