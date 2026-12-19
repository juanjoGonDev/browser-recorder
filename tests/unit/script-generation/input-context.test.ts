import { describe, expect, it } from 'vitest';

import {
  isFieldFocused,
  nextOffsetMs,
} from '../../../src/script-generation/domain/input-context.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';

const EMAIL: Target = {
  locator: { kind: 'label', text: 'Email' },
  nth: null,
  framePath: [],
  description: 'Email',
};
const NAME: Target = {
  locator: { kind: 'label', text: 'Name' },
  nth: null,
  framePath: [],
  description: 'Name',
};

const click = (
  target: Target,
  offsetMs: number,
  pageId: RecordingEvent['pageId'] = 'page1',
) =>
  ({
    kind: 'click',
    offsetMs,
    pageId,
    target,
    button: 'left',
    modifiers: [],
  }) satisfies RecordingEvent;
const fill = (target: Target, offsetMs: number) =>
  ({
    kind: 'fill',
    offsetMs,
    pageId: 'page1',
    target,
    value: 'x',
    isSensitive: false,
  }) satisfies RecordingEvent;
const press = (key: string, offsetMs: number) =>
  ({
    kind: 'press',
    offsetMs,
    pageId: 'page1',
    target: null,
    key,
  }) satisfies RecordingEvent;
const scroll = (offsetMs: number) =>
  ({
    kind: 'scroll',
    offsetMs,
    pageId: 'page1',
    target: null,
    x: 0,
    y: 10,
  }) satisfies RecordingEvent;
const waitForUrl = (offsetMs: number) =>
  ({
    kind: 'wait-for-url',
    offsetMs,
    pageId: 'page1',
    url: 'https://example.com/',
  }) satisfies RecordingEvent;

describe('src/script-generation/domain/input-context.ts', () => {
  describe('isFieldFocused', () => {
    it('is true right after a click on the same target', () => {
      const events = [click(EMAIL, 100), fill(EMAIL, 900)];
      expect(isFieldFocused(events, 1)).toBe(true);
    });

    it('is true right after a double click on the same target', () => {
      const events: RecordingEvent[] = [
        {
          kind: 'dblclick',
          offsetMs: 100,
          pageId: 'page1',
          target: EMAIL,
          modifiers: [],
        },
        fill(EMAIL, 900),
      ];
      expect(isFieldFocused(events, 1)).toBe(true);
    });

    it.each(['Tab', 'Shift+Tab'])('is true right after a %s press', (key) => {
      const events = [press(key, 100), fill(EMAIL, 900)];
      expect(isFieldFocused(events, 1)).toBe(true);
    });

    it('is false after a click on another target', () => {
      expect(isFieldFocused([click(NAME, 100), fill(EMAIL, 900)], 1)).toBe(
        false,
      );
    });

    it('is false when the same locator differs in nth or frame path', () => {
      const nth = { ...EMAIL, nth: 1 };
      const framed = { ...EMAIL, framePath: ['iframe#a'] };
      expect(isFieldFocused([click(nth, 100), fill(EMAIL, 900)], 1)).toBe(
        false,
      );
      expect(isFieldFocused([click(framed, 100), fill(EMAIL, 900)], 1)).toBe(
        false,
      );
    });

    it('is false after a click on the same target on another page', () => {
      const events = [click(EMAIL, 100, 'page2'), fill(EMAIL, 900)];
      expect(isFieldFocused(events, 1)).toBe(false);
    });

    it('is false after another key or another action in between', () => {
      expect(isFieldFocused([press('Enter', 100), fill(EMAIL, 900)], 1)).toBe(
        false,
      );
      expect(
        isFieldFocused(
          [click(EMAIL, 100), press('Enter', 200), fill(EMAIL, 900)],
          2,
        ),
      ).toBe(false);
    });

    it('is false for the first event and when nothing came before', () => {
      expect(isFieldFocused([fill(EMAIL, 900)], 0)).toBe(false);
    });

    it('walks back over follow-ups and passive steps', () => {
      const events = [
        click(EMAIL, 100),
        waitForUrl(200),
        scroll(300),
        fill(EMAIL, 900),
      ];
      expect(isFieldFocused(events, 3)).toBe(true);
    });

    it('decides from the first action only, even when an older click matches', () => {
      const events = [click(EMAIL, 100), click(NAME, 200), fill(EMAIL, 900)];
      expect(isFieldFocused(events, 2)).toBe(false);
    });
  });

  describe('nextOffsetMs', () => {
    it('is the offset of the following event', () => {
      const events = [click(EMAIL, 100), fill(EMAIL, 900), press('Tab', 1500)];
      expect(nextOffsetMs(events, 0)).toBe(900);
      expect(nextOffsetMs(events, 1)).toBe(1500);
    });

    it('is null for the last event', () => {
      expect(nextOffsetMs([click(EMAIL, 100), fill(EMAIL, 900)], 1)).toBeNull();
    });
  });
});
