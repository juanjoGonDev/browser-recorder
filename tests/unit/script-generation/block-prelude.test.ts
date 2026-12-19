import { describe, expect, it, vi } from 'vitest';

import {
  CLOUDFLARE_PAGE,
  F5_PAGE,
  F5_SUPPORT_ID,
  MENTIONS_REJECTED_PAGE,
} from '../../support/block-pages.ts';
import type { BlockError } from '../../support/load-block-prelude.ts';
import {
  fakeContext,
  fakeResponse,
  loadBlockPrelude,
} from '../../support/load-block-prelude.ts';
import type { FakeResponseOptions } from '../../support/load-block-prelude.ts';

const { createBlockDetection, createTabs } = loadBlockPrelude();
const KIB = 1024;
const SCAN_LIMIT = 64 * KIB;
const LOGIN = 'https://h.test/login';

function rig(bodyTimeoutMs = 50, popupWaitMs = 80, statusBodyTimeoutMs = 50) {
  const context = fakeContext();
  const failures: BlockError[] = [];
  const printed: string[] = [];
  const tabs = createTabs(context);
  tabs.start();
  const detection = createBlockDetection(context, {
    tabs,
    print: (line) => printed.push(line),
    fail: (error) => {
      failures.push(error as BlockError);
      return Promise.resolve();
    },
    isFailed: () => failures.length > 0,
    describeStep: () => 2,
    elapsed: () => 15,
    bodyTimeoutMs,
    popupWaitMs,
    statusBodyTimeoutMs,
  });
  detection.start();
  const receive = async (options: FakeResponseOptions): Promise<void> => {
    context.emit('response', fakeResponse(options));
    await detection.idle();
  };
  return { receive, failures, printed, detection, context };
}

describe('src/script-generation/domain/block-prelude.ts', () => {
  it('blocks an F5 page served with status 200 and names vendor, status and ID', async () => {
    const { receive, failures } = rig();
    await receive({ url: LOGIN, body: F5_PAGE });
    expect(failures).toHaveLength(1);
    expect(failures[0]?.message).toBe(
      `Blocked by F5 at ${LOGIN} (HTTP 200, support ID ${F5_SUPPORT_ID})`,
    );
    expect(failures[0]?.block).toStrictEqual({
      tab: 1,
      reason: 'signature',
      status: 200,
      vendor: 'F5',
      supportId: F5_SUPPORT_ID,
      url: LOGIN,
    });
  });

  it('blocks a 403 even when the body carries no signature', async () => {
    const { receive, failures } = rig();
    await receive({ url: LOGIN, status: 403, body: 'Forbidden' });
    expect(failures[0]?.message).toBe(
      `Blocked at ${LOGIN} (HTTP 403, vendor unknown)`,
    );
    expect(failures[0]?.block).toMatchObject({
      reason: 'status',
      vendor: null,
      supportId: null,
    });
  });

  it('keeps the status reason but names the vendor of a 403 with a signature', async () => {
    const { receive, failures } = rig();
    await receive({ url: LOGIN, status: 403, body: CLOUDFLARE_PAGE });
    expect(failures[0]?.block).toMatchObject({
      reason: 'status',
      vendor: 'Cloudflare',
    });
  });

  it('blocks a 429', async () => {
    const { receive, failures } = rig();
    await receive({ url: LOGIN, status: 429, body: 'Slow down' });
    expect(failures[0]?.block).toMatchObject({ status: 429, reason: 'status' });
  });

  it('ignores a 403 from an iframe document and from a subresource', async () => {
    const { receive, failures, printed } = rig();
    await receive({ status: 403, isMainFrame: false });
    await receive({ status: 403, isNavigation: false });
    expect(failures).toHaveLength(0);
    expect(printed).toHaveLength(0);
  });

  it('lets a 404 page and a page that mentions rejected pass', async () => {
    const { receive, failures, printed } = rig();
    await receive({ url: LOGIN, status: 404, body: 'Not here' });
    await receive({ url: LOGIN, body: MENTIONS_REJECTED_PAGE });
    expect(failures).toHaveLength(0);
    expect(printed).toHaveLength(2);
  });

  it('prints one nav marker per main-frame document with a reduced url', async () => {
    const { receive, printed } = rig();
    await receive({ method: 'POST', body: 'ok' });
    expect(printed).toStrictEqual([
      '::nav {"step":2,"tab":1,"status":200,"method":"POST","url":"https://h.test/login","ms":15}',
    ]);
  });

  it('never reads the body of a redirect', async () => {
    const { receive, failures } = rig();
    const body = vi.fn(() => Promise.resolve(Buffer.from(F5_PAGE)));
    await receive({ status: 302, body });
    expect(body).not.toHaveBeenCalled();
    expect(failures).toHaveLength(0);
  });

  it('never reads a body that is not text, but keeps the status rule', async () => {
    const { receive, failures } = rig();
    const body = vi.fn(() => Promise.resolve(Buffer.from(F5_PAGE)));
    await receive({
      status: 403,
      headers: { 'content-type': 'image/gif' },
      body,
    });
    expect(body).not.toHaveBeenCalled();
    expect(failures).toHaveLength(1);
  });

  it('never reads a body larger than 1 MiB, but keeps the status rule', async () => {
    const { receive, failures } = rig();
    const body = vi.fn(() => Promise.resolve(Buffer.from(F5_PAGE)));
    await receive({
      status: 403,
      headers: {
        'content-type': 'text/html',
        'content-length': String(KIB * KIB + 1),
      },
      body,
    });
    expect(body).not.toHaveBeenCalled();
    expect(failures).toHaveLength(1);
    expect(failures[0]?.block).toMatchObject({
      reason: 'status',
      vendor: null,
    });
  });

  it('still reads a body of exactly 1 MiB', async () => {
    const { receive, failures } = rig();
    const body = vi.fn(() => Promise.resolve(Buffer.from(F5_PAGE)));
    await receive({
      headers: {
        'content-type': 'text/html',
        'content-length': String(KIB * KIB),
      },
      body,
    });
    expect(body).toHaveBeenCalledTimes(1);
    expect(failures[0]?.block).toMatchObject({ vendor: 'F5' });
  });

  it('scans a body whose content type is absent and only its first 64 KiB', async () => {
    const { receive, failures } = rig();
    await receive({ headers: {}, body: F5_PAGE });
    expect(failures).toHaveLength(1);
    const late = rig();
    await late.receive({ body: `${' '.repeat(SCAN_LIMIT)}${F5_PAGE}` });
    expect(late.failures).toHaveLength(0);
  });

  it('still finds a signature that starts 60 KiB into the body', async () => {
    const { receive, failures } = rig();
    await receive({ body: `${' '.repeat(60 * KIB)}${F5_PAGE}` });
    expect(failures[0]?.block).toMatchObject({ vendor: 'F5' });
  });

  it('falls back to the status rule when the body never arrives', async () => {
    const { receive, failures } = rig(30);
    await receive({ status: 403, body: () => new Promise<Buffer>(() => {}) });
    expect(failures[0]?.block).toMatchObject({
      reason: 'status',
      vendor: null,
    });
  });

  it('fails a 403 after the short status wait when its body hangs', async () => {
    const { receive, failures } = rig(60_000, 80, 30);
    const startedAt = performance.now();
    await receive({ status: 403, body: () => new Promise<Buffer>(() => {}) });
    expect(failures[0]?.block).toMatchObject({ status: 403, vendor: null });
    expect(performance.now() - startedAt).toBeLessThan(1000);
  });

  it('still waits the full body time for a status 200 page', async () => {
    const { context, failures, detection } = rig(60_000, 80, 10);
    const late = (): Promise<Buffer> =>
      new Promise((resolve) => {
        setTimeout(() => {
          resolve(Buffer.from(F5_PAGE));
        }, 40);
      });
    context.emit('response', fakeResponse({ body: late }));
    await detection.idle();
    expect(failures[0]?.block).toMatchObject({ status: 200, vendor: 'F5' });
  });

  it('ignores later documents once a failure started', async () => {
    const { receive, failures } = rig();
    await receive({ body: F5_PAGE });
    await receive({ status: 429, body: 'again' });
    expect(failures).toHaveLength(1);
  });

  it('lets idle wait for a body that is still being read', async () => {
    const { context, failures, detection } = rig();
    const slow = (): Promise<Buffer> =>
      new Promise((resolve) => {
        setTimeout(() => {
          resolve(Buffer.from(F5_PAGE));
        }, 20);
      });
    context.emit('response', fakeResponse({ body: slow }));
    expect(failures).toHaveLength(0);
    await detection.idle();
    expect(failures).toHaveLength(1);
  });

  it('attributes the first document of a popup to the page that appears next', async () => {
    const { context, failures, detection } = rig();
    context.emit(
      'response',
      fakeResponse({ isFrameAvailable: false, body: F5_PAGE }),
    );
    context.emit('page', {});
    await detection.idle();
    expect(failures[0]?.block).toMatchObject({ tab: 1, vendor: 'F5' });
    const opener = rig();
    const existing = {};
    opener.context.emit('page', existing);
    opener.context.emit('response', fakeResponse({ page: existing }));
    opener.context.emit(
      'response',
      fakeResponse({ isFrameAvailable: false, status: 429 }),
    );
    opener.context.emit('page', {});
    await opener.detection.idle();
    expect(opener.failures[0]?.block).toMatchObject({ tab: 2, status: 429 });
  });

  it('ignores a frameless document when no new page appears', async () => {
    const { context, failures, printed, detection } = rig();
    context.emit(
      'response',
      fakeResponse({ isFrameAvailable: false, status: 403 }),
    );
    await detection.idle();
    expect(failures).toHaveLength(0);
    expect(printed).toHaveLength(0);
  });

  it('never throws on a response it cannot read and keeps working after it', async () => {
    const { context, receive, failures } = rig();
    expect(() => context.emit('response', {})).not.toThrow();
    await receive({ status: 429, body: 'slow' });
    expect(failures).toHaveLength(1);
  });
});
