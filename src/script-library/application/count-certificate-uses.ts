import type { RecordingListing } from './ports/recording-repository.ts';

/** Invalid entries never count: their assignment cannot be trusted. */
export function countCertificateUses(
  listings: readonly RecordingListing[],
  certificateId: string,
): number {
  return listings.filter(
    (listing) =>
      listing.kind === 'valid' &&
      listing.summary.certificateId === certificateId,
  ).length;
}
