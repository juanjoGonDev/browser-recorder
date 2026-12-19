import { describe, expect, it } from 'vitest';

import {
  fitCertificate,
  planColumns,
} from '../../../src/tui/render/screens/library-rows.ts';

describe('src/tui/render/screens/library-rows.ts', () => {
  describe('fitCertificate', () => {
    const expired = {
      marker: '!',
      label: 'JUAN JOSE GARCIA LOPEZ - PERSONAL',
      suffix: ' (expired)',
      shortSuffix: ' (exp.)',
    };

    it('shows the whole cell when it fits', () => {
      expect(fitCertificate(expired, 60)).toBe(
        '! JUAN JOSE GARCIA LOPEZ - PERSONAL (expired)',
      );
    });

    it('keeps the status word and cuts the middle of the label', () => {
      expect(fitCertificate(expired, 28)).toBe('! JUAN JOS…ERSONAL (expired)');
    });

    it('switches to the short status word when the label would be unreadable', () => {
      expect(
        fitCertificate(
          { ...expired, suffix: ' (expiring soon)', shortSuffix: ' (soon)' },
          20,
        ),
      ).toBe('! JUAN …SONAL (soon)');
    });

    it('clips when even the short word leaves no room', () => {
      expect(fitCertificate(expired, 8)).toBe('! JUAN …');
    });
  });

  describe('planColumns', () => {
    it('grows the certificate cell only into the room above a comfortable name', () => {
      const plan = planColumns(76, 200);
      expect(plan.name).toBe(24);
      expect(plan.certificate).toBe(34);
    });

    it('grows the cell no wider than the longest certificate text', () => {
      const plan = planColumns(76, 30);
      expect(plan.certificate).toBe(30);
      expect(plan.name).toBe(28);
    });

    it('keeps the default cell when nothing longer is wanted', () => {
      expect(planColumns(76, 10).certificate).toBe(28);
    });

    it('has no certificate column when no recording has a certificate', () => {
      const plan = planColumns(76, 0);
      expect(plan.hasCertificate).toBe(false);
      expect(plan.certificate).toBe(0);
    });
  });
});
