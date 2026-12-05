import { describe, expect, it, vi } from 'vitest';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { renderLibraryScreen } from '../../../src/tui/render/screens/library-screen.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { BUNDLED_CHOICE } from '../../support/browser-fixtures.ts';
import { plainContext } from '../../support/render-context.ts';
import { clickPayload, domSignal } from '../../support/session-signals.ts';
import { collect, setup, START_MS } from '../../support/app-services-rig.ts';

const START_URL = 'https://a.test/start';

function request(origin: string) {
  return { kind: 'certificate-requested', origin } as const;
}

function saved(rig: ReturnType<typeof setup>, slug: string): Recording {
  const files = rig.repository.files.get(slug);
  return JSON.parse(files?.recordingJson ?? '{}') as Recording;
}

async function begin(rig: ReturnType<typeof setup>, name = 'Demo') {
  const live = await rig.services.recording.start({
    name,
    startUrl: START_URL,
    browser: BUNDLED_CHOICE,
  });
  return { live, session: rig.launcher.sessions.at(-1) };
}

describe('src/composition/recording-launch.ts certificate requests', () => {
  it('agrees across the stop result, the closing update and the file', async () => {
    const rig = setup({ isHeadless: true });
    const { live, session } = await begin(rig);
    const updates = collect(live);
    session?.emit(domSignal(START_MS + 10, clickPayload()));
    session?.emit(request('https://secure.test'));
    session?.emit(request('https://secure.test'));
    session?.emit(request('https://other.test'));
    const result = await live.stop();
    const expected = ['https://secure.test', 'https://other.test'];
    expect(result).toEqual({ certificateRequests: expected });
    expect(saved(rig, 'demo').certificateRequests).toEqual(expected);
    expect(updates.at(-1)).toMatchObject({
      isClosed: true,
      certificateRequests: expected,
    });
    const earlier = updates.slice(0, -1);
    expect(earlier.length).toBeGreaterThan(0);
    expect(earlier.map((update) => update.certificateRequests)).toEqual(
      earlier.map(() => []),
    );
  });

  it('reports the origins on the closing update when the browser is closed', async () => {
    const rig = setup({ isHeadless: true });
    const { live, session } = await begin(rig);
    const updates = collect(live);
    session?.emit(request('https://secure.test'));
    session?.emit({
      kind: 'browser-closed',
      receivedAt: START_MS + 5,
      pageId: 'page1',
    });
    await vi.waitFor(() => {
      expect(updates.at(-1)?.isClosed).toBe(true);
    });
    expect(updates.at(-1)?.certificateRequests).toEqual([
      'https://secure.test',
    ]);
    expect(saved(rig, 'demo').certificateRequests).toEqual([
      'https://secure.test',
    ]);
  });

  it('writes no key and reports none when no site asked', async () => {
    const rig = setup({ isHeadless: true });
    const { live, session } = await begin(rig);
    session?.emit(domSignal(START_MS + 10, clickPayload()));
    await expect(live.stop()).resolves.toEqual({ certificateRequests: [] });
    expect(rig.repository.files.get('demo')?.recordingJson).not.toContain(
      'certificateRequests',
    );
  });

  it('leaves out the origins the launch certificate covers', async () => {
    const rig = setup({ isHeadless: true });
    const id = await rig.importCertificate('valid');
    const live = await rig.services.recording.start({
      name: 'Demo',
      startUrl: START_URL,
      browser: BUNDLED_CHOICE,
      certificate: { id, origins: ['https://a.test'] },
    });
    const session = rig.launcher.sessions.at(-1);
    session?.emit(request('https://a.test'));
    session?.emit(request('https://c.test'));
    await expect(live.stop()).resolves.toEqual({
      certificateRequests: ['https://c.test'],
    });
    const file = saved(rig, 'demo');
    expect(file.certificate?.origins).toEqual(['https://a.test']);
    expect(file.certificateRequests).toEqual(['https://c.test']);
  });

  it('reports nothing and keeps the earlier file when the final save fails', async () => {
    const rig = setup({ isHeadless: true });
    const { live, session } = await begin(rig);
    const before = rig.repository.files.get('demo');
    vi.spyOn(rig.repository, 'write').mockRejectedValue(new Error('disk full'));
    session?.emit(request('https://secure.test'));
    await expect(live.stop()).rejects.toThrow('disk full');
    expect(rig.repository.files.get('demo')).toEqual(before);
    expect(before?.recordingJson).not.toContain('secure.test');
  });

  it('shows no marker in the library: two rows differing only by requests render alike', async () => {
    const withRequests = setup({ isHeadless: true });
    const without = setup({ isHeadless: true });
    for (const [rig, origin] of [
      [withRequests, 'https://secure.test'],
      [without, null],
    ] as const) {
      const { live, session } = await begin(rig, 'Same name');
      if (origin !== null) session?.emit(request(origin));
      await live.stop();
    }
    const rowsOf = async (rig: ReturnType<typeof setup>) => {
      const entries = await rig.services.library.list();
      return renderLibraryScreen(
        {
          kind: 'library',
          entries,
          cursor: { selected: 0, top: 0 },
          mode: { kind: 'browse' },
          error: null,
          certificateNotice: null,
          timing: RECORDED_TIMING,
        },
        plainContext({ width: 80 }),
      ).body;
    };
    expect(saved(withRequests, 'same-name').certificateRequests).toEqual([
      'https://secure.test',
    ]);
    expect(await rowsOf(withRequests)).toEqual(await rowsOf(without));
  });
});
