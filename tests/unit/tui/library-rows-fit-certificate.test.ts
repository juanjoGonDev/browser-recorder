import { describe, expect, it } from 'vitest';

import { fitCertificate } from '../../../src/tui/render/screens/library-rows.ts';

describe('src/tui/render/screens/library-rows.ts fitCertificate', () => {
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
