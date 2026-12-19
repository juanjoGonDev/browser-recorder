import { describe, expect, it } from 'vitest';
import { trackSavedCertificateRequests } from '../../../src/composition/saved-certificate-requests.ts';
import type { RecordingSink } from '../../../src/recording-capture/application/ports/recording-sink.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { recordingOf } from '../../support/golden-recordings.ts';

function failingOnce(saved: Recording[]): {
  readonly sink: RecordingSink;
  failNext(): void;
} {
  let shouldFail = false;
  return {
    failNext: () => {
      shouldFail = true;
    },
    sink: {
      save: (recording) => {
        if (shouldFail) {
          shouldFail = false;
          return Promise.reject(new Error('disk full'));
        }
        saved.push(recording);
        return Promise.resolve();
      },
    },
  };
}

const withRequests = (...origins: string[]): Recording =>
  recordingOf([], { certificateRequests: origins });

describe('src/composition/saved-certificate-requests.ts', () => {
  it('reports nothing before any save', () => {
    const tracked = trackSavedCertificateRequests(failingOnce([]).sink);
    expect(tracked.current()).toEqual([]);
  });

  it('reports the field of the last save and hands the exact recording on', async () => {
    const saved: Recording[] = [];
    const tracked = trackSavedCertificateRequests(failingOnce(saved).sink);
    const first = withRequests('https://a.test');
    const second = withRequests('https://a.test', 'https://b.test');
    await tracked.sink.save(first);
    expect(tracked.current()).toEqual(['https://a.test']);
    await tracked.sink.save(second);
    expect(tracked.current()).toEqual(['https://a.test', 'https://b.test']);
    expect(saved).toEqual([first, second]);
    expect(saved[1]).toBe(second);
  });

  it('reports nothing for a save without the field', async () => {
    const tracked = trackSavedCertificateRequests(failingOnce([]).sink);
    await tracked.sink.save(withRequests('https://a.test'));
    await tracked.sink.save(recordingOf([]));
    expect(tracked.current()).toEqual([]);
  });

  it('reports nothing when the last attempt failed, even after an earlier success', async () => {
    const inner = failingOnce([]);
    const tracked = trackSavedCertificateRequests(inner.sink);
    await tracked.sink.save(withRequests('https://a.test'));
    inner.failNext();
    await expect(
      tracked.sink.save(withRequests('https://a.test', 'https://b.test')),
    ).rejects.toThrow('disk full');
    expect(tracked.current()).toEqual([]);
  });

  it('recovers when a later attempt succeeds', async () => {
    const inner = failingOnce([]);
    const tracked = trackSavedCertificateRequests(inner.sink);
    inner.failNext();
    await tracked.sink.save(withRequests('https://a.test')).catch(() => 0);
    await tracked.sink.save(withRequests('https://c.test'));
    expect(tracked.current()).toEqual(['https://c.test']);
  });
});
