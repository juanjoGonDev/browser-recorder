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
      signal.kind === 'certificate-requested' || signal.kind === 'page-crashed'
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

  it('uses stable CDP entry IDs across a same-document Back traversal', async () => {
    const rig = await factory.start('auto-post.html');
    await rig.waitForSignal('navigation');
    const firstSignal = rig.signalsOfKind('navigation')[0];
    if (firstSignal.kind !== 'navigation') {
      throw new Error('missing first navigation');
    }
    const first = firstSignal;

    await navigateAt(rig, 3000, async () => {
      await rig.firstPage().evaluate(() => {
        history.pushState({ step: 2 }, '', '?step=2');
      });
    });
    const pushedSignal = rig.signalsOfKind('navigation').at(-1);
    if (pushedSignal?.kind !== 'navigation') {
      throw new Error('missing pushed navigation');
    }
    await navigateAt(rig, 4000, () => rig.firstPage().goBack());
    const backSignal = rig.signalsOfKind('navigation').at(-1);
    if (backSignal?.kind !== 'navigation') {
      throw new Error('missing Back navigation');
    }

    expect(first.entryId).toBeTypeOf('number');
    expect(pushedSignal.entryId).toBeTypeOf('number');
    expect(pushedSignal.entryId).not.toBe(first.entryId);
    expect(backSignal.entryId).toBe(first.entryId);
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
