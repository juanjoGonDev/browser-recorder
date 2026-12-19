import { describe, expect, it } from 'vitest';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { setup, type CertificateKind } from '../../support/app-services-rig.ts';
import { recordingOf } from '../../support/golden-recordings.ts';

const EVENTS = [
  { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://a.test/' },
] as const;
const SLUGS = ['first', 'second'] as const;

/** An expired certificate cannot be assigned any more, so its assignments are stored as they were made. */
async function assignedRig(kind: CertificateKind) {
  const rig = setup();
  const id = await rig.importCertificate(kind);
  const assignment = { id, origins: ['https://a.test'] };
  for (const slug of SLUGS) {
    rig.repository.files.set(slug, {
      recordingJson: JSON.stringify(
        recordingOf([...EVENTS], { slug, name: slug, certificate: assignment }),
      ),
      scriptMjs: `// script of ${slug}`,
    });
  }
  return { ...rig, id };
}

const bytesOf = (rig: Awaited<ReturnType<typeof assignedRig>>) =>
  SLUGS.map((slug) => rig.repository.files.get(slug));

describe('renaming a certificate that recordings use', () => {
  it.each<CertificateKind>(['valid', 'expired'])(
    'leaves the recordings and their scripts byte-identical for a %s certificate',
    async (kind) => {
      const rig = await assignedRig(kind);
      const before = structuredClone(bytesOf(rig));
      expect(before[0]?.recordingJson).toContain(rig.id);

      const renamed = await rig.services.certificates.rename(
        rig.id,
        'Renamed cert',
      );

      expect(renamed.label).toBe('Renamed cert');
      expect(bytesOf(rig)).toStrictEqual(before);
    },
  );

  it('keeps both recordings on the same certificate, now under the new label', async () => {
    const rig = await assignedRig('valid');
    await rig.services.certificates.rename(rig.id, 'Renamed cert');
    for (const slug of SLUGS) {
      const live = await rig.services.replay.start(slug, RECORDED_TIMING);
      const child = rig.spawner.children.at(-1);
      expect(child?.stdin[0]).toContain('pfx-valid');
      child?.exit(0);
      await live.finished;
    }
    const listed = await rig.services.certificates.list();
    expect(listed.map((view) => view.label)).toStrictEqual(['Renamed cert']);
  });
});
