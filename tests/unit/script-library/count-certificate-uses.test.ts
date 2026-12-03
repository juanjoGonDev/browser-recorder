import { describe, expect, it } from 'vitest';

import { countCertificateUses } from '../../../src/script-library/application/count-certificate-uses.ts';
import { summarizeRecording } from '../../../src/script-library/domain/summarize-recording.ts';
import type { RecordingListing } from '../../../src/script-library/application/ports/recording-repository.ts';
import { recordingOf } from '../../support/golden-recordings.ts';

function valid(slug: string, certificateId?: string): RecordingListing {
  const certificate =
    certificateId === undefined
      ? {}
      : { certificate: { id: certificateId, origins: ['https://a.test'] } };
  return {
    kind: 'valid',
    summary: summarizeRecording(recordingOf([], { slug, ...certificate })),
  };
}

describe('countCertificateUses', () => {
  const listings: readonly RecordingListing[] = [
    valid('one', 'c1'),
    valid('two', 'c1'),
    valid('three', 'c1'),
    valid('four', 'c2'),
    valid('five'),
    { kind: 'invalid', slug: 'broken', reason: 'references c1' },
  ];

  it('counts valid recordings assigned to the certificate', () => {
    expect(countCertificateUses(listings, 'c1')).toBe(3);
  });

  it('counts a different certificate separately and zero for an unknown one', () => {
    expect(countCertificateUses(listings, 'c2')).toBe(1);
    expect(countCertificateUses(listings, 'nope')).toBe(0);
  });
});
