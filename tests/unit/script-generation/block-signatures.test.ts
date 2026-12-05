import { describe, expect, it } from 'vitest';

import { BLOCK_SIGNATURES } from '../../../src/script-generation/domain/block-signatures.ts';
import {
  AKAMAI_PAGE,
  AKAMAI_REFERENCE,
  CLOUDFLARE_522_PAGE,
  CLOUDFLARE_NO_ID_PAGE,
  CLOUDFLARE_PAGE,
  CLOUDFLARE_RAY_ID,
  F5_PAGE,
  F5_SUPPORT_ID,
  HOSTILE_ID_PAGE,
  IMPERVA_INCIDENT,
  IMPERVA_PAGE,
  MENTIONS_REJECTED_PAGE,
} from '../../support/block-pages.ts';
import { loadBlockPrelude } from '../../support/load-block-prelude.ts';

const { findBlockSignature } = loadBlockPrelude();

describe('src/script-generation/domain/block-signatures.ts', () => {
  it('holds exactly one row each for F5, Cloudflare, Akamai and Imperva', () => {
    expect(BLOCK_SIGNATURES.map((row) => row.vendor)).toStrictEqual([
      'F5',
      'Cloudflare',
      'Akamai',
      'Imperva',
    ]);
  });

  it.each([
    ['F5', F5_PAGE, F5_SUPPORT_ID],
    ['Cloudflare', CLOUDFLARE_PAGE, CLOUDFLARE_RAY_ID],
    ['Akamai', AKAMAI_PAGE, AKAMAI_REFERENCE],
    ['Imperva', IMPERVA_PAGE, IMPERVA_INCIDENT],
  ])(
    'extracts the %s vendor and ID through the loaded prelude',
    (vendor, page, id) => {
      expect(findBlockSignature(page)).toStrictEqual({
        vendor,
        supportId: id,
      });
    },
  );

  it('does not treat a Cloudflare 522 origin error as a block', () => {
    expect(findBlockSignature(CLOUDFLARE_522_PAGE)).toBeNull();
  });

  it('does not treat a page that merely says rejected as a block', () => {
    expect(findBlockSignature(MENTIONS_REJECTED_PAGE)).toBeNull();
  });

  it('names the vendor and omits an unreadable ID', () => {
    expect(findBlockSignature(CLOUDFLARE_NO_ID_PAGE)).toStrictEqual({
      vendor: 'Cloudflare',
      supportId: null,
    });
  });

  it('drops an ID longer than 64 characters instead of emitting it', () => {
    expect(findBlockSignature(HOSTILE_ID_PAGE)).toStrictEqual({
      vendor: 'F5',
      supportId: null,
    });
  });

  it('matches whatever the letter case of the page', () => {
    expect(findBlockSignature(F5_PAGE.toUpperCase())).toStrictEqual({
      vendor: 'F5',
      supportId: F5_SUPPORT_ID,
    });
  });
});
