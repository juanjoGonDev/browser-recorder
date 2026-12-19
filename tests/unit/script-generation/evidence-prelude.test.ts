import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { FakeSession } from '../../support/load-evidence-prelude.ts';
import { loadEvidencePrelude } from '../../support/load-evidence-prelude.ts';
import { createDirectorySymlink } from '../../support/directory-symlink.ts';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const HTML = '<!DOCTYPE html><html><body>hello</body></html>';
const MIB = 1024 * 1024;
const MAX_HTML_BYTES = 2 * MIB;
const MAX_TABS = 8;

interface PageSpec {
  readonly isClosed?: boolean;
  readonly html?: string;
  readonly hang?: string;
  readonly fail?: readonly string[];
}

function sessionFor(
  spec: PageSpec,
  sent: string[],
  detached: string[],
): FakeSession {
  return {
    send: (method) => {
      sent.push(method);
      if (spec.hang === method) return new Promise(() => {});
      if (spec.fail?.includes(method) === true)
        return Promise.reject(new Error('gone'));
      if (method === 'Page.captureScreenshot') {
        return Promise.resolve({ data: PNG_BYTES.toString('base64') });
      }
      if (method === 'DOM.getDocument')
        return Promise.resolve({ root: { nodeId: 1 } });
      return Promise.resolve({ outerHTML: spec.html ?? HTML });
    },
    detach: () => {
      detached.push('detached');
      return Promise.resolve();
    },
  };
}

describe('src/script-generation/domain/evidence-prelude.ts', () => {
  let runDir: string;

  beforeEach(() => {
    runDir = mkdtempSync(path.join(tmpdir(), 'evidence-'));
  });

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true });
  });

  function rig(
    specs: readonly PageSpec[],
    runDirectory: string | null = runDir,
    write = writeFileSync,
  ) {
    const sent: string[] = [];
    const detached: string[] = [];
    const printed: string[] = [];
    const pages = specs.map((spec) => ({
      isClosed: () => spec.isClosed === true,
    }));
    const context = Object.assign(new EventEmitter(), {
      pages: () => pages,
      newCDPSession: (page: object) => {
        const spec = specs[pages.indexOf(page as (typeof pages)[number])] ?? {};
        if (spec.isClosed === true) return Promise.reject(new Error('closed'));
        return Promise.resolve(sessionFor(spec, sent, detached));
      },
    });
    const prelude = loadEvidencePrelude(write);
    const tabs = prelude.createTabs(context);
    tabs.start();
    const evidence = prelude.createEvidence(context, {
      tabs,
      runDir: runDirectory ?? undefined,
      print: (line) => printed.push(line),
      timeoutMs: 40,
    });
    return { evidence, sent, detached, printed };
  }

  const files = (): string[] => readdirSync(runDir).sort();

  it('uses only the three DevTools methods and detaches the session', async () => {
    const { evidence, sent, detached } = rig([{}]);
    await evidence.capture();
    expect(sent).toStrictEqual([
      'Page.captureScreenshot',
      'DOM.getDocument',
      'DOM.getOuterHTML',
    ]);
    expect(detached).toStrictEqual(['detached']);
  });

  it('writes the screenshot and the html of each tab and announces them', async () => {
    const { evidence, printed } = rig([{}, { html: '<html>two</html>' }]);
    await evidence.capture();
    expect(files()).toStrictEqual([
      'page-1.html',
      'page-1.png',
      'page-2.html',
      'page-2.png',
    ]);
    expect(readFileSync(path.join(runDir, 'page-1.png'))).toStrictEqual(
      PNG_BYTES,
    );
    expect(readFileSync(path.join(runDir, 'page-2.html'), 'utf8')).toBe(
      '<html>two</html>',
    );
    expect(printed).toStrictEqual([
      '::evidence {"tab":1,"screenshot":"page-1.png","html":"page-1.html","isHtmlTruncated":false}',
      '::evidence {"tab":2,"screenshot":"page-2.png","html":"page-2.html","isHtmlTruncated":false}',
    ]);
  });

  it('writes nothing and opens no session without a usable run directory', async () => {
    const notADirectory = path.join(runDir, 'plain-file');
    writeFileSync(notADirectory, 'x');
    const aLink = path.join(runDir, 'link');
    mkdirSync(path.join(runDir, 'real'));
    createDirectorySymlink(path.join(runDir, 'real'), aLink);
    const unusable = [
      null,
      '',
      'relative/dir',
      path.join(runDir, 'missing'),
      notADirectory,
      aLink,
    ];
    const before = files();
    for (const candidate of unusable) {
      const { evidence, sent, printed } = rig([{}], candidate);
      await evidence.capture();
      expect(sent).toStrictEqual([]);
      expect(printed).toStrictEqual([]);
    }
    expect(files()).toStrictEqual(before);
  });

  it('truncates html above 2 MiB and says so', async () => {
    const { evidence, printed } = rig([
      { html: 'a'.repeat(MAX_HTML_BYTES + 10) },
    ]);
    await evidence.capture();
    expect(readFileSync(path.join(runDir, 'page-1.html')).length).toBe(
      MAX_HTML_BYTES,
    );
    expect(printed[0]).toContain('"isHtmlTruncated":true');
  });

  it('keeps html of exactly 2 MiB whole', async () => {
    const { evidence, printed } = rig([{ html: 'a'.repeat(MAX_HTML_BYTES) }]);
    await evidence.capture();
    expect(printed[0]).toContain('"isHtmlTruncated":false');
  });

  it('never overwrites an existing file', async () => {
    writeFileSync(path.join(runDir, 'page-1.png'), 'old');
    const { evidence, printed } = rig([{}]);
    await evidence.capture();
    expect(readFileSync(path.join(runDir, 'page-1.png'), 'utf8')).toBe('old');
    expect(printed[0]).toContain('"screenshot":null,"html":"page-1.html"');
  });

  it('captures at most eight tabs', async () => {
    const { evidence, printed } = rig(
      Array.from({ length: MAX_TABS + 2 }, () => ({})),
    );
    await evidence.capture();
    expect(printed).toHaveLength(MAX_TABS);
    expect(files()).toContain('page-8.png');
    expect(files()).not.toContain('page-9.png');
  });

  it('skips a closed page and still captures the others', async () => {
    const { evidence, printed } = rig([{ isClosed: true }, {}]);
    await evidence.capture();
    expect(printed).toStrictEqual([
      '::evidence {"tab":2,"screenshot":"page-2.png","html":"page-2.html","isHtmlTruncated":false}',
    ]);
  });

  it('gives up on a hung call after the timeout and keeps what it has', async () => {
    const { evidence, printed, detached } = rig([{ hang: 'DOM.getDocument' }]);
    await evidence.capture();
    expect(printed).toStrictEqual([
      '::evidence {"tab":1,"screenshot":"page-1.png","html":null,"isHtmlTruncated":false}',
    ]);
    expect(detached).toStrictEqual(['detached']);
  });

  it('keeps the html when the screenshot fails and announces nothing when both fail', async () => {
    const htmlOnly = rig([{ fail: ['Page.captureScreenshot'] }]);
    await htmlOnly.evidence.capture();
    expect(htmlOnly.printed).toStrictEqual([
      '::evidence {"tab":1,"screenshot":null,"html":"page-1.html","isHtmlTruncated":false}',
    ]);
    const nothing = rig([
      { fail: ['Page.captureScreenshot', 'DOM.getDocument'] },
    ]);
    await nothing.evidence.capture();
    expect(nothing.printed).toStrictEqual([]);
  });
});
