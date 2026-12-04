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
});
