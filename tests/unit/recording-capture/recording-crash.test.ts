import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { START_MS, begin } from '../../support/recording-run-rig.ts';
import { clickPayload, domSignal } from '../../support/session-signals.ts';

describe('src/recording-capture/application/recording-session.ts (page crash)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('publishes the notice and keeps the session open', async () => {
    const harness = await begin();
    harness.browser.emit({ kind: 'page-crashed', pageId: 'page1' });
    expect(harness.updates.at(-1)).toMatchObject({
      hasCrashedPage: true,
      isClosed: false,
      events: [],
    });
  });

  it('keeps reporting the notice while events arrive', async () => {
    const harness = await begin();
    harness.browser.emit({ kind: 'page-crashed', pageId: 'page1' });
    harness.browser.emit(domSignal(START_MS + 100, clickPayload()));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(harness.updates.at(-1)).toMatchObject({
      hasCrashedPage: true,
      events: [{ kind: 'click' }],
    });
  });

  it('does not save the recording by itself', async () => {
    const harness = await begin();
    harness.browser.emit({ kind: 'page-crashed', pageId: 'page1' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(harness.saves).toEqual([]);
  });

  it('clears the notice when the run ends', async () => {
    const harness = await begin();
    harness.browser.emit({ kind: 'page-crashed', pageId: 'page1' });
    await harness.live.stop();
    expect(harness.updates.at(-1)).toMatchObject({
      isClosed: true,
      hasCrashedPage: false,
    });
  });
});
