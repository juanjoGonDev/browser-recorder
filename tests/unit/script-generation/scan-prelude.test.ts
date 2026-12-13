import { describe, expect, it } from 'vitest';

import {
  loadScanPrelude,
  type CandidateCheck,
  type FakeCandidate,
  type FakeCandidates,
  type ObserveOptions,
  type PickSpec,
} from '../../support/load-scan-prelude.ts';

const runtime = loadScanPrelude();
const OPEN_PAGE = {
  isClosed: () => false,
  waitForLoadState: () => Promise.resolve(),
};
const FROM = { kind: 'absolute', date: '2027-01-14' } as const;
const DATE_ATTRIBUTE = { kind: 'attribute', name: 'data-date' } as const;

/** A candidate showing `date` in its `data-date` attribute. */
function slot(date: string | null, reads: string[] = []): FakeCandidate {
  return {
    count: () => Promise.resolve(1),
    getAttribute: () => {
      reads.push(String(date));
      return Promise.resolve(date);
    },
    innerText: () => Promise.resolve(date ?? ''),
    isEnabled: () => Promise.resolve(true),
  };
}

function slots(items: readonly FakeCandidate[]): FakeCandidates {
  return {
    count: () => Promise.resolve(items.length),
    nth: (index) => items[index],
  };
}

/** On or after 2027-01-14, read from `data-date` as an ISO date. */
const onOrAfter: CandidateCheck = async (probe, item) =>
  probe.inRange(await probe.date(item, DATE_ATTRIBUTE, ['iso']), {
    kind: 'on-or-after',
    date: FROM,
  });

interface Rig {
  readonly lines: string[];
  readonly pauses: number[];
  readonly skipped: Set<number>;
  readonly options: ObserveOptions;
}

function rig(): Rig {
  const lines: string[] = [];
  const pauses: number[] = [];
  const skipped = new Set<number>();
  const options: ObserveOptions = {
    env: { BROWSER_RECORDER_TODAY: '2027-01-01' },
    sleep: (ms) =>
      new Promise((resolve) => {
        setTimeout(resolve, Math.min(ms, 5));
      }),
    skipped,
    print: (line) => lines.push(line),
    pause: (ms) => pauses.push(ms),
    guard: (work) => work,
    rewind: () => undefined,
    setStep: () => undefined,
    pauseForHuman: () => Promise.resolve(),
  };
  return { lines, pauses, skipped, options };
}

function spec(overrides: Partial<PickSpec> = {}): PickSpec {
  return {
    page: OPEN_PAGE,
    step: 3,
    windowMs: 0,
    maxCandidates: 100,
    ifNone: 'fail',
    ...overrides,
  };
}

describe('src/script-generation/domain/scan-prelude.ts', () => {
  describe('rt.pick', () => {
    it('picks the first candidate in document order that satisfies the check', async () => {
      const { options, lines } = rig();
      const reads: string[] = [];
      const items = [
        slot('2027-01-12', reads),
        slot('2027-01-15', reads),
        slot('2027-01-16', reads),
      ];
      const picked = await runtime
        .createPicking(options)
        .pick(spec(), slots(items), onOrAfter);
      expect(picked).toMatchObject({ position: 1, scanned: 2 });
      expect(picked?.locator).toBe(items[1]);
      expect(lines).toContain('::pick 3 2 2');
      expect(reads).toEqual([
        '2027-01-12',
        '2027-01-15',
        '2027-01-12',
        '2027-01-15',
      ]);
    });

    it('waits for candidates that render late, inside its window', async () => {
      const { options, lines } = rig();
      const startedAt = performance.now();
      const late = [slot('2027-02-01')];
      const locator: FakeCandidates = {
        count: () =>
          Promise.resolve(performance.now() - startedAt < 40 ? 0 : late.length),
        nth: (index) => late[index],
      };
      const picked = await runtime
        .createPicking(options)
        .pick(spec({ windowMs: 500 }), locator, onOrAfter);
      expect(picked).toMatchObject({ position: 0, scanned: 1 });
      expect(lines).toContain('::pick 3 1 1');
    });

    it('fails with the not-found outcome when nothing matches and ifNone is fail', async () => {
      const { options, lines } = rig();
      const outcome = runtime
        .createPicking(options)
        .pick(
          spec(),
          slots([slot('2027-01-12'), slot('2027-01-13')]),
          onOrAfter,
        );
      await expect(outcome).rejects.toBeInstanceOf(runtime.notFoundError);
      await expect(outcome).rejects.toMatchObject({ exitCode: 3 });
      expect(lines).toContain('::none 3 none-found');
    });

    it('reports an empty page as not found, never as unreadable', async () => {
      const { options, lines } = rig();
      await expect(
        runtime.createPicking(options).pick(spec(), slots([]), onOrAfter),
      ).rejects.toBeInstanceOf(runtime.notFoundError);
      expect(lines).toContain('::none 3 none-found');
    });

    it('skips the step when nothing matches and ifNone is skip', async () => {
      const { options, lines, skipped } = rig();
      const picked = await runtime
        .createPicking(options)
        .pick(spec({ ifNone: 'skip' }), slots([slot('2027-01-12')]), onOrAfter);
      expect(picked).toBeNull();
      expect(lines).toContain('::skip 3 3');
      expect([...skipped]).toEqual([3]);
    });

    it('is a technical error when every scanned candidate is unreadable', async () => {
      const { options, lines } = rig();
      const outcome = runtime
        .createPicking(options)
        .pick(
          spec(),
          slots([slot('January 15'), slot('15/01/2027')]),
          onOrAfter,
        );
      await expect(outcome).rejects.toThrow(
        'No candidate had a readable date (formats tried: iso)',
      );
      await expect(outcome).rejects.not.toBeInstanceOf(runtime.notFoundError);
      expect(lines.some((line) => line.startsWith('::none'))).toBe(false);
    });

    it('is not found when some candidate was readable, even if others were not', async () => {
      const { options } = rig();
      const items = [slot('January 15'), slot('2027-01-12')];
      await expect(
        runtime.createPicking(options).pick(spec(), slots(items), onOrAfter),
      ).rejects.toBeInstanceOf(runtime.notFoundError);
    });

    it('warns once that only the first candidates were checked', async () => {
      const { options, lines } = rig();
      const items = Array.from({ length: 5 }, () => slot('2027-01-12'));
      const picking = runtime.createPicking(options);
      const config = spec({ maxCandidates: 2, windowMs: 20 });
      await expect(
        picking.pick(config, slots(items), onOrAfter),
      ).rejects.toBeInstanceOf(runtime.notFoundError);
      const warnings = lines.filter((line) => line.startsWith('::warn'));
      expect(warnings).toEqual([
        '::warn "Only the first 2 of 5 matching elements were checked"',
      ]);
    });

    it('excludes the scan from the schedule clock', async () => {
      const { options, pauses } = rig();
      await runtime
        .createPicking(options)
        .pick(spec(), slots([slot('2027-01-15')]), onOrAfter);
      expect(pauses).toHaveLength(1);
      expect(pauses[0]).toBeGreaterThanOrEqual(0);
    });

    it('scans again when the chosen candidate changed before it was used', async () => {
      const { options, lines } = rig();
      const replaced = [slot('2027-01-15'), slot('2027-01-16')];
      let calls = 0;
      // The first candidate holds when chosen, then a re-render takes it away.
      const where: CandidateCheck = (probe, item) => {
        calls += 1;
        return item === replaced[0] && calls > 1
          ? Promise.resolve('fails')
          : onOrAfter(probe, item);
      };
      const picked = await runtime
        .createPicking(options)
        .pick(spec(), slots(replaced), where);
      expect(picked).toMatchObject({ position: 1 });
      expect(lines).toContain('::pick 3 2 2');
    });

    it('keeps the first candidate when a rebuild made its first read miss', async () => {
      const { options, lines } = rig();
      const rebuilt = [slot('2027-01-15'), slot('2027-01-16')];
      let firstReads = 0;
      const where: CandidateCheck = (probe, item) => {
        if (item !== rebuilt[0]) return onOrAfter(probe, item);
        firstReads += 1;
        return firstReads === 1
          ? Promise.resolve('pending')
          : onOrAfter(probe, item);
      };
      const picked = await runtime
        .createPicking(options)
        .pick(spec(), slots(rebuilt), where);
      expect(picked).toMatchObject({ position: 0 });
      expect(picked?.locator).toBe(rebuilt[0]);
      expect(lines).toContain('::pick 3 1 1');
    });

    it('still picks a later candidate when the earlier ones keep failing', async () => {
      const { options } = rig();
      const items = [
        slot('2027-01-12'),
        slot('2027-01-13'),
        slot('2027-01-15'),
      ];
      const picked = await runtime
        .createPicking(options)
        .pick(spec(), slots(items), onOrAfter);
      expect(picked).toMatchObject({ position: 2 });
    });

    it('fails when the candidates changed twice while picking', async () => {
      const { options } = rig();
      let calls = 0;
      // Every candidate holds the first time it is read, never the second.
      const where: CandidateCheck = (probe, item) => {
        calls += 1;
        return calls % 2 === 0
          ? Promise.resolve('fails')
          : onOrAfter(probe, item);
      };
      await expect(
        runtime
          .createPicking(options)
          .pick(spec(), slots([slot('2027-01-15'), slot('2027-01-16')]), where),
      ).rejects.toThrow('The candidates changed while step 3 was picking.');
    });

    it('fails when the tab is closed', async () => {
      const { options } = rig();
      const closed = { ...OPEN_PAGE, isClosed: () => true };
      await expect(
        runtime
          .createPicking(options)
          .pick(spec({ page: closed }), slots([]), onOrAfter),
      ).rejects.toThrow('The tab of the condition is closed');
    });
  });
});
