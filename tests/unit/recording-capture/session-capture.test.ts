import { describe, expect, it } from 'vitest';
import type { PageSignal } from '../../../src/recording-capture/application/ports/browser-launcher.ts';
import { SessionCapture } from '../../../src/recording-capture/application/session-capture.ts';
import {
  clickPayload,
  domSignal,
  pageClosedSignal,
  pageOpenedSignal,
} from '../../support/session-signals.ts';

const T0 = 1000;
const SECURE = 'https://secure.test';

function capture(handedOver: readonly string[] = []): SessionCapture {
  return new SessionCapture({ t0: T0, handedOverOrigins: handedOver });
}

const confirmOpened: PageSignal = {
  kind: 'dialog-opened',
  receivedAt: 1100,
  pageId: 'page1',
  dialogType: 'confirm',
  message: 'Sure?',
  defaultValue: '',
};

describe('src/recording-capture/application/session-capture.ts', () => {
  describe('apply', () => {
    it('reports a timeline change for a recorded event', () => {
      const session = capture();
      expect(session.apply(domSignal(1500, clickPayload()))).toBe('timeline');
      expect(session.events).toMatchObject([{ kind: 'click', offsetMs: 500 }]);
    });

    it('reports a requests change for a new certificate request, once', () => {
      const session = capture();
      const signal = { kind: 'certificate-requested', origin: SECURE } as const;
      expect(session.apply(signal)).toBe('requests');
      expect(session.apply(signal)).toBe('none');
      expect(session.certificateRequests).toEqual([SECURE]);
      expect(session.events).toEqual([]);
    });

    it('ignores a certificate request for an origin the handoff covers', () => {
      const session = capture([SECURE]);
      const change = session.apply({
        kind: 'certificate-requested',
        origin: SECURE,
      });
      expect(change).toBe('none');
      expect(session.certificateRequests).toEqual([]);
    });

    it('reports a notice for an opened dialog and keeps it pending', () => {
      const session = capture();
      expect(session.apply(confirmOpened)).toBe('notice');
      expect(session.pendingDialog).toBe(confirmOpened);
      expect(session.events).toEqual([]);
    });

    it('records a dialog the browser closed itself and clears the prompt', () => {
      const session = capture();
      session.apply(confirmOpened);
      const change = session.apply({
        kind: 'dialog-closed',
        receivedAt: 1200,
        pageId: 'page1',
        dialogType: 'confirm',
        message: 'Sure?',
        action: 'accept',
        promptText: null,
      });
      expect(change).toBe('timeline');
      expect(session.pendingDialog).toBeNull();
      expect(session.events).toMatchObject([{ kind: 'dialog' }]);
    });

    it('reports the end when the browser closes', () => {
      const session = capture();
      const change = session.apply({
        kind: 'browser-closed',
        receivedAt: 1500,
        pageId: 'page1',
      });
      expect(change).toBe('ended');
    });

    it('reports the end when the last page closes, and not before', () => {
      const session = capture();
      session.apply(pageOpenedSignal(1100, 'page2'));
      expect(session.apply(pageClosedSignal(1200, 'page2'))).toBe('timeline');
      expect(session.apply(pageClosedSignal(1300, 'page1'))).toBe('ended');
    });
  });

  describe('answerDialog', () => {
    it('clears the prompt and records the answer', () => {
      const session = capture();
      session.apply(confirmOpened);
      const change = session.answerDialog(
        { action: 'dismiss', promptText: null },
        1400,
      );
      expect(change).toBe('timeline');
      expect(session.pendingDialog).toBeNull();
      expect(session.events).toMatchObject([
        { kind: 'dialog', action: 'dismiss', offsetMs: 400 },
      ]);
    });

    it('does nothing when no dialog is pending', () => {
      const session = capture();
      const change = session.answerDialog(
        { action: 'accept', promptText: null },
        1400,
      );
      expect(change).toBe('none');
      expect(session.events).toEqual([]);
    });
  });

  describe('elapsedMs and durationMs', () => {
    it('measures from the start', () => {
      expect(capture().elapsedMs(3500)).toBe(2500);
    });

    it('never reports a duration shorter than the last event offset', () => {
      const session = capture();
      session.apply(domSignal(6000, clickPayload()));
      expect(session.durationMs(2000)).toBe(5000);
      expect(session.durationMs(9000)).toBe(8000);
    });
  });

  describe('a crashed page', () => {
    const crash = { kind: 'page-crashed', pageId: 'page1' } as const;

    it('starts with no notice', () => {
      expect(capture().hasCrashedPage).toBe(false);
    });

    it('raises the notice without touching the timeline', () => {
      const session = capture();
      expect(session.apply(crash)).toBe('notice');
      expect(session.hasCrashedPage).toBe(true);
      expect(session.events).toEqual([]);
    });

    it('keeps the notice after a second crash, events and time', () => {
      const session = capture();
      session.apply(crash);
      session.apply({ kind: 'page-crashed', pageId: 'page2' });
      session.apply(domSignal(1500, clickPayload()));
      expect(session.hasCrashedPage).toBe(true);
      expect(session.elapsedMs(40_000)).toBe(39_000);
    });

    it('keeps capturing on the other pages', () => {
      const session = capture();
      session.apply(pageOpenedSignal(1100, 'page2'));
      session.apply({ kind: 'page-crashed', pageId: 'page1' });
      const change = session.apply(
        domSignal(1500, clickPayload(), { pageId: 'page2' }),
      );
      expect(change).toBe('timeline');
      expect(session.events).toMatchObject([
        { kind: 'page-opened' },
        { kind: 'click', pageId: 'page2' },
      ]);
    });
  });
});
