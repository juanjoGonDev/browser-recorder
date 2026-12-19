import { describe, expect, it } from 'vitest';

import type { FakeScrollSession } from '../../support/load-scroll-prelude.ts';
import { loadScrollPrelude } from '../../support/load-scroll-prelude.ts';

interface Sent {
  readonly method: string;
  readonly params: Record<string, unknown> | undefined;
}

function rig(exceptionText: string | null = null) {
  const sent: Sent[] = [];
  const detached: boolean[] = [];
  const session: FakeScrollSession = {
    send: (method, params) => {
      sent.push({ method, params });
      if (method === 'Page.getFrameTree') {
        return Promise.resolve({ frameTree: { frame: { id: 'main' } } });
      }
      if (method === 'Page.createIsolatedWorld') {
        return Promise.resolve({ executionContextId: 7 });
      }
      const exceptionDetails =
        exceptionText === null
          ? undefined
          : { text: exceptionText, exception: { description: exceptionText } };
      return Promise.resolve({ result: { value: null }, exceptionDetails });
    },
    detach: () => {
      detached.push(true);
      return Promise.resolve();
    },
  };
  const context = { newCDPSession: () => Promise.resolve(session) };
  const scrolling = loadScrollPrelude().createScrolling(context, {
    elementTimeoutMs: 100,
  });
  const page = { mainFrame: () => ({}) };
  return { scrolling, page, sent, detached };
}

describe('src/script-generation/domain/scroll-prelude.ts', () => {
  it('scrolls the window inside an isolated world and detaches', async () => {
    const { scrolling, page, sent, detached } = rig();
    await scrolling.scrollTo(page, [], [0, 640]);
    const call = sent.find(({ method }) => method === 'Runtime.callFunctionOn');
    expect(call?.params).toMatchObject({
      executionContextId: 7,
      arguments: [{ value: 0 }, { value: 640 }],
    });
    expect(String(call?.params?.['functionDeclaration'])).toContain(
      'window.scrollTo',
    );
    expect(sent.map(({ method }) => method)).toStrictEqual([
      'Page.getFrameTree',
      'Page.createIsolatedWorld',
      'Runtime.callFunctionOn',
    ]);
    expect(detached).toStrictEqual([true]);
  });

  it('reports the first line of a page-side failure and still detaches', async () => {
    const { scrolling, page, detached } = rig('Error: no scroller\nat <anon>');
    await expect(scrolling.scrollTo(page, [], [0, 1])).rejects.toThrow(
      /^no scroller$/u,
    );
    expect(detached).toStrictEqual([true]);
  });

  describe('the position read back', () => {
    interface Called {
      readonly name: string;
      readonly world: unknown;
    }

    function positionRig(valueOf: (name: string, world: unknown) => unknown) {
      const called: Called[] = [];
      const detached: boolean[] = [];
      const session: FakeScrollSession = {
        send: (method, params) => {
          if (method === 'Page.getFrameTree') {
            return Promise.resolve({
              frameTree: {
                frame: { id: 'main' },
                childFrames: [{ frame: { id: 'child' } }],
              },
            });
          }
          if (method === 'Page.createIsolatedWorld') {
            const id = params?.['frameId'] === 'main' ? 7 : 8;
            return Promise.resolve({ executionContextId: id });
          }
          const name =
            /function (\w+)/u.exec(
              String(params?.['functionDeclaration']),
            )?.[1] ?? '?';
          const world = params?.['executionContextId'];
          called.push({ name, world });
          return Promise.resolve({ result: { value: valueOf(name, world) } });
        },
        detach: () => {
          detached.push(true);
          return Promise.resolve();
        },
      };
      const context = { newCDPSession: () => Promise.resolve(session) };
      const scrolling = loadScrollPrelude().createScrolling(context, {
        elementTimeoutMs: 100,
      });
      const element = { dispatchEvent: () => Promise.resolve() };
      return { scrolling, called, detached, element };
    }

    const page = { mainFrame: () => ({}) };

    it('reads the window in the main isolated world when the chain is empty, and detaches', async () => {
      const { scrolling, called, detached } = positionRig(() => [0, 217]);

      const position = await scrolling.positionOf(page, [], () => 7);

      expect(position).toStrictEqual([0, 217]);
      expect(called).toStrictEqual([{ name: 'readWindowPosition', world: 7 }]);
      expect(detached).toStrictEqual([true]);
    });

    it('arms a position probe, dispatches at the element and answers the position the world that saw it read', async () => {
      const { scrolling, called, detached, element } = positionRig(
        (name, world) =>
          name === 'readScrollProbe'
            ? { position: world === 8 ? [3, 217] : null, error: '' }
            : null,
      );

      const position = await scrolling.positionOf(page, [element], () => 7);

      expect(position).toStrictEqual([3, 217]);
      expect(called.map((call) => call.name)).toStrictEqual([
        'armPositionProbe',
        'armPositionProbe',
        'readScrollProbe',
        'readScrollProbe',
      ]);
      expect(detached).toStrictEqual([true]);
    });

    it('answers null when no world saw the element', async () => {
      const { scrolling, element } = positionRig(() => ({
        position: null,
        error: '',
      }));

      await expect(
        scrolling.positionOf(page, [element], () => 7),
      ).resolves.toBeNull();
    });
  });

  describe('the generic probe', () => {
    function probeRig(failingCall?: string) {
      const log: string[] = [];
      const session: FakeScrollSession = {
        send: (method, params) => {
          if (method === 'Page.getFrameTree') {
            return Promise.resolve({
              frameTree: {
                frame: { id: 'main' },
                childFrames: [{ frame: { id: 'child' } }],
              },
            });
          }
          if (method === 'Page.createIsolatedWorld') {
            const id = params?.['frameId'] === 'main' ? 7 : 8;
            return Promise.resolve({ executionContextId: id });
          }
          const name = /function (\w+)/u.exec(
            String(params?.['functionDeclaration']),
          )?.[1];
          log.push(`${name ?? '?'}@${String(params?.['executionContextId'])}`);
          if (name === failingCall) {
            return Promise.reject(new Error('context destroyed'));
          }
          return Promise.resolve({ result: { value: name } });
        },
        detach: () => {
          log.push('detach');
          return Promise.resolve();
        },
      };
      const context = { newCDPSession: () => Promise.resolve(session) };
      const scrolling = loadScrollPrelude().createScrolling(context, {
        elementTimeoutMs: 100,
      });
      const target = {
        dispatchEvent: (type: string) => {
          log.push(`dispatch:${type.startsWith('br-') ? 'event' : type}`);
          return Promise.resolve();
        },
      };
      return { scrolling, session, log, target };
    }

    function armProbe(): void {}
    function readProbe(): void {}
    const probe = {
      arm: armProbe,
      read: readProbe,
      args: [1, 2],
      lookupMs: () => 7,
    };

    it('arms every world, dispatches at the last element, then reads every world', async () => {
      const { scrolling, session, log, target } = probeRig();

      const probed = await scrolling.probeElement(session, [target], probe);

      expect(log).toStrictEqual([
        'armProbe@7',
        'armProbe@8',
        'dispatch:event',
        'readProbe@7',
        'readProbe@8',
      ]);
      expect(probed.worlds).toStrictEqual([7, 8]);
      expect(probed.states).toStrictEqual(['readProbe', 'readProbe']);
      expect(probed.type).toMatch(/^br-probe-/u);
    });

    it('still reads every world and then rethrows when the dispatch fails', async () => {
      const { scrolling, session, log } = probeRig();
      const failing = {
        dispatchEvent: () => Promise.reject(new Error('detached')),
      };

      await expect(
        scrolling.probeElement(session, [failing], probe),
      ).rejects.toThrow(/^detached$/u);

      expect(log).toStrictEqual([
        'armProbe@7',
        'armProbe@8',
        'readProbe@7',
        'readProbe@8',
      ]);
    });

    it('releases the probe in every world, then rethrows, when a read fails after arming', async () => {
      const { scrolling, session, log, target } = probeRig('readProbe');
      function releaseProbe(): void {}

      await expect(
        scrolling.probeElement(session, [target], {
          ...probe,
          release: releaseProbe,
        }),
      ).rejects.toThrow(/context destroyed/u);

      expect(
        log.filter((entry) => entry.startsWith('releaseProbe')),
      ).toStrictEqual(['releaseProbe@7', 'releaseProbe@8']);
    });

    it('leaves a probe with no release alone when a read fails', async () => {
      const { scrolling, session, log, target } = probeRig('readProbe');

      await expect(
        scrolling.probeElement(session, [target], probe),
      ).rejects.toThrow(/context destroyed/u);

      expect(log.filter((entry) => entry.startsWith('release'))).toStrictEqual(
        [],
      );
    });

    describe('the timeout of each lookup', () => {
      const elementTimeoutMs = 100;
      const leadLookupMs = 7;
      const lookupMs = (): number => leadLookupMs;

      function timedTarget(seen: number[]) {
        return {
          dispatchEvent: (
            _type: string,
            _init: object,
            options: { timeout: number },
          ) => {
            seen.push(options.timeout);
            return Promise.resolve();
          },
          elementHandle: (options: { timeout: number }) => {
            seen.push(options.timeout);
            return Promise.resolve({
              contentFrame: () => Promise.resolve({}),
              dispose: () => Promise.resolve(),
            });
          },
        };
      }

      function scrollRig() {
        const session: FakeScrollSession = {
          send: (method) => {
            if (method === 'Page.getFrameTree') {
              return Promise.resolve({ frameTree: { frame: { id: 'main' } } });
            }
            if (method === 'Page.createIsolatedWorld') {
              return Promise.resolve({ executionContextId: 7 });
            }
            const value = { scrolled: true, position: [0, 5], error: '' };
            return Promise.resolve({ result: { value } });
          },
          detach: () => Promise.resolve(),
        };
        const context = { newCDPSession: () => Promise.resolve(session) };
        const scrolling = loadScrollPrelude().createScrolling(context, {
          elementTimeoutMs,
        });
        return {
          scrolling,
          page: { mainFrame: () => ({}) },
          seen: [] as number[],
        };
      }

      it('waits for the dispatch as long as the caller says, never longer', async () => {
        const { scrolling, session } = probeRig();
        const seen: number[] = [];

        await scrolling.probeElement(session, [timedTarget(seen)], {
          ...probe,
          lookupMs,
        });
        await scrolling.probeElement(session, [timedTarget(seen)], {
          ...probe,
          lookupMs: () => leadLookupMs + 1,
        });

        expect(seen).toStrictEqual([leadLookupMs, leadLookupMs + 1]);
      });

      it('bounds the lookup of every frame host and the session the same way', async () => {
        const { scrolling } = probeRig();
        const page = { mainFrame: () => ({}) };
        const seen: number[] = [];
        const chain = [timedTarget(seen), timedTarget(seen)];

        await scrolling.withSession({ page, chain, lookupMs }, () =>
          Promise.resolve(),
        );

        expect(seen).toStrictEqual([leadLookupMs]);
      });

      it('keeps the strict timeout for the plain scrollTo of a step', async () => {
        const { scrolling, page, seen } = scrollRig();

        await scrolling.scrollTo(page, [timedTarget(seen)], [0, 5]);

        expect(seen).toStrictEqual([elementTimeoutMs]);
      });

      it('lets a finish bound the lookup of its scrollTo', async () => {
        const { scrolling, page, seen } = scrollRig();

        await scrolling.scrollWithin(page, [timedTarget(seen)], {
          position: [0, 5],
          lookupMs,
        });

        expect(seen).toStrictEqual([leadLookupMs]);
      });

      it('bounds the lookup of every frame host of a read-back too, not only its dispatch', async () => {
        const { scrolling, page, seen } = scrollRig();
        const chain = [timedTarget(seen), timedTarget(seen)];

        await scrolling.positionOf(page, chain, lookupMs);

        expect(seen).toStrictEqual([leadLookupMs, leadLookupMs]);
      });

      it('bounds the lookup of every frame host of a bounded scrollTo too', async () => {
        const { scrolling, page, seen } = scrollRig();
        const chain = [timedTarget(seen), timedTarget(seen)];

        await scrolling.scrollWithin(page, chain, {
          position: [0, 5],
          lookupMs,
        });

        expect(seen).toStrictEqual([leadLookupMs, leadLookupMs]);
      });

      it('bounds the lookup of the read-back by what the caller says', async () => {
        const { scrolling, page, seen } = scrollRig();

        await scrolling.positionOf(page, [timedTarget(seen)], lookupMs);
        await scrolling.positionOf(page, [timedTarget(seen)], () => 9);

        expect(seen).toStrictEqual([leadLookupMs, 9]);
      });
    });
    it('hands the session to the callback and detaches after a failure', async () => {
      const { scrolling, log } = probeRig();
      const page = { mainFrame: () => ({}) };

      await expect(
        scrolling.withSession({ page, chain: [], lookupMs: () => 7 }, () =>
          Promise.reject(new Error('boom')),
        ),
      ).rejects.toThrow(/^boom$/u);
      const value = await scrolling.withSession(
        { page, chain: [], lookupMs: () => 7 },
        () => Promise.resolve('done'),
      );

      expect(value).toBe('done');
      expect(log).toStrictEqual(['detach', 'detach']);
    });
  });
});
