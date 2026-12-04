import { describe, expect, it } from 'vitest';
import {
  applySignal,
  createTimeline,
} from '../../../src/recording-capture/application/session-timeline.ts';
import { useSessionRig } from '../../support/session-rig.ts';
import type { SessionRig } from '../../support/session-rig.ts';

const START_AT_MS = 1000;

/** The recording events the signals so far fold into. */
function eventsOf(rig: SessionRig) {
  const timeline = createTimeline(START_AT_MS);
  return rig.signals.reduce(
    (folded, signal) =>
      signal.kind === 'certificate-requested'
        ? folded
        : applySignal(folded, signal),
    timeline,
  ).events;
}

/** Moves the fake clock, runs `trigger`, waits for the navigation it causes. */
async function navigateAt(
  rig: SessionRig,
  atMs: number,
  trigger: () => Promise<unknown>,
): Promise<void> {
  const seen = rig.signalsOfKind('navigation').length;
  rig.clock.setTime(atMs);
  await trigger();
  await rig.waitForSignal('navigation', seen + 1);
}

describe('src/recording-capture/application/session-timeline.ts with a real browser', () => {
  const factory = useSessionRig();

  it('runs without opening a browser window', () => {
    expect(process.env.BROWSER_RECORDER_HEADLESS).toBe('1');
  });

  it('records wait-for-url for a POST the page submitted 2 s after loading', async () => {
    const rig = await factory.start('auto-post.html');
    await rig.waitForSignal('navigation');

    await navigateAt(rig, 3000, () =>
      rig.firstPage().evaluate(() => {
        document.querySelector<HTMLFormElement>('#auto')?.submit();
      }),
    );

    expect(eventsOf(rig)).toMatchObject([
      { kind: 'goto' },
      { kind: 'wait-for-url', url: rig.urlFor('nav-b.html') },
    ]);
  });

  it('records wait-for-url for a script redirect 3 s after loading', async () => {
    const rig = await factory.start('auto-post.html');
    await rig.waitForSignal('navigation');

    await navigateAt(rig, 4000, () =>
      rig.firstPage().evaluate(() => {
        location.replace('nav-b.html');
      }),
    );

    expect(eventsOf(rig)).toMatchObject([
      { kind: 'goto' },
      { kind: 'wait-for-url', url: rig.urlFor('nav-b.html') },
    ]);
  });

  it('records no step for a self-reload nobody asked for', async () => {
    const rig = await factory.start('auto-post.html');
    await rig.waitForSignal('navigation');

    await navigateAt(rig, 2200, () =>
      rig.firstPage().evaluate(() => {
        location.reload();
      }),
    );

    expect(rig.signalsOfKind('navigation').at(1)).toMatchObject({
      navigationType: 'reload',
      isPageInitiated: true,
    });
    expect(eventsOf(rig)).toMatchObject([{ kind: 'goto' }]);
    expect(eventsOf(rig)).toHaveLength(1);
  });

  it('records a click then wait-for-url for a link the user followed', async () => {
    const rig = await factory.start('auto-post.html');
    await rig.waitForSignal('navigation');

    await navigateAt(rig, 2000, () => rig.firstPage().click('#to-b'));

    expect(eventsOf(rig)).toMatchObject([
      { kind: 'goto' },
      { kind: 'click' },
      { kind: 'wait-for-url', url: rig.urlFor('nav-b.html') },
    ]);
  });

  it('records goto for a navigation the browser started', async () => {
    const rig = await factory.start('auto-post.html');
    await rig.waitForSignal('navigation');

    await navigateAt(rig, 9000, () =>
      rig.firstPage().goto(rig.urlFor('nav-b.html')),
    );

    expect(rig.signalsOfKind('navigation').at(1)).toMatchObject({
      isPageInitiated: false,
    });
    expect(eventsOf(rig)).toMatchObject([
      { kind: 'goto' },
      { kind: 'goto', url: rig.urlFor('nav-b.html') },
    ]);
  });

  it('records reload for a reload the browser started', async () => {
    const rig = await factory.start('auto-post.html');
    await rig.waitForSignal('navigation');

    await navigateAt(rig, 9000, () => rig.firstPage().reload());

    expect(eventsOf(rig)).toMatchObject([{ kind: 'goto' }, { kind: 'reload' }]);
  });
});
