import { describe, expect, it } from 'vitest';

import {
  emptyContext,
  fakeRequest,
  fakeResponseOf,
  loadRequestPrelude,
} from '../../support/load-request-prelude.ts';

const { createRequestLog, createTabs } = loadRequestPrelude();

function rig() {
  const context = emptyContext();
  const printed: string[] = [];
  const tabs = createTabs(context);
  tabs.start();
  createRequestLog(context, {
    tabs,
    print: (line) => printed.push(line),
    describeStep: () => 4,
    elapsed: () => 830,
  }).start();
  return { context, printed };
}

describe('src/script-generation/domain/request-prelude.ts', () => {
  it('lists a response with status 404 with a reduced url', () => {
    const { context, printed } = rig();
    context.emit('response', fakeResponseOf(404, fakeRequest()));
    expect(printed).toStrictEqual([
      '::request {"step":4,"tab":1,"status":404,"failure":null,"type":"script","method":"GET","url":"https://h.test/a.js","ms":830}',
    ]);
  });

  it('does not list a successful response, and lists from status 400', () => {
    const { context, printed } = rig();
    context.emit('response', fakeResponseOf(200, fakeRequest()));
    context.emit('response', fakeResponseOf(399, fakeRequest()));
    context.emit('response', fakeResponseOf(400, fakeRequest()));
    expect(printed).toHaveLength(1);
    expect(printed[0]).toContain('"status":400');
  });

  it('lists a failed request with its error text and no status', () => {
    const { context, printed } = rig();
    context.emit(
      'requestfailed',
      fakeRequest({ errorText: 'net::ERR_CONNECTION_REFUSED' }),
    );
    expect(printed[0]).toContain(
      '"status":null,"failure":"net::ERR_CONNECTION_REFUSED"',
    );
  });

  it('replaces an error text that is not plain with a fixed word', () => {
    const { context, printed } = rig();
    context.emit('requestfailed', fakeRequest({ errorText: '"}\n::done 1' }));
    context.emit('requestfailed', fakeRequest({ errorText: null }));
    expect(printed).toHaveLength(2);
    expect(printed[0]).toContain('"failure":"failed"');
    expect(printed[1]).toContain('"failure":"failed"');
  });

  it('numbers the tab of the page that made the request', () => {
    const { context, printed } = rig();
    const popup = {};
    context.emit('response', fakeResponseOf(500, fakeRequest({ page: {} })));
    context.emit('response', fakeResponseOf(500, fakeRequest({ page: popup })));
    expect(printed.map((line) => /"tab":(\d)/u.exec(line)?.[1])).toStrictEqual([
      '1',
      '2',
    ]);
  });

  it('skips a request that has no frame, such as a service worker fetch', () => {
    const { context, printed } = rig();
    context.emit('response', fakeResponseOf(500, fakeRequest({ page: null })));
    expect(printed).toStrictEqual([]);
  });

  it('never throws on an object it cannot read', () => {
    const { context, printed } = rig();
    expect(() => context.emit('response', { status: () => 500 })).not.toThrow();
    expect(() => context.emit('requestfailed', {})).not.toThrow();
    context.emit('response', fakeResponseOf(500, fakeRequest()));
    expect(printed).toHaveLength(1);
  });
});
