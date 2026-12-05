import { describe, expect, it } from 'vitest';

import { deriveCertificateOrigins } from '../../../src/script-library/domain/derive-certificate-origins.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { recordingOf } from '../../support/golden-recordings.ts';

const BASE = { offsetMs: 0, pageId: 'page1' } as const;

function goto(url: string): RecordingEvent {
  return { ...BASE, kind: 'goto', url };
}

function waitForUrl(url: string): RecordingEvent {
  return { ...BASE, kind: 'wait-for-url', url };
}

function pageOpened(url: string): RecordingEvent {
  return {
    ...BASE,
    kind: 'page-opened',
    openerPageId: null,
    cause: 'user',
    url,
  };
}

describe('deriveCertificateOrigins', () => {
  it('lists https origins of the start url and navigations, first seen first', () => {
    const recording = recordingOf(
      [
        goto('https://b.test/y'),
        pageOpened('https://a.test/z'),
        goto('http://c.test'),
      ],
      { startUrl: 'https://a.test/x' },
    );
    expect(deriveCertificateOrigins(recording)).toEqual([
      'https://a.test',
      'https://b.test',
    ]);
  });

  it('reads wait-for-url events and drops the default port', () => {
    const recording = recordingOf([waitForUrl('https://d.test:443/p')], {
      startUrl: null,
    });
    expect(deriveCertificateOrigins(recording)).toEqual(['https://d.test']);
  });

  it('lists each origin of a login chain once, in first-seen order', () => {
    const recording = recordingOf(
      [
        waitForUrl('https://sede.test/icp/acEntrada'),
        waitForUrl('https://pasarela.clave.test/Proxy2/ServiceProvider'),
        waitForUrl(
          'https://pasarela-ident.clave.test/IdP2/AuthenticateCitizen',
        ),
        waitForUrl('https://sede.test/icp/acEntrada'),
        waitForUrl('http://insecure.test/hop'),
      ],
      { startUrl: null },
    );
    expect(deriveCertificateOrigins(recording)).toEqual([
      'https://sede.test',
      'https://pasarela.clave.test',
      'https://pasarela-ident.clave.test',
    ]);
  });

  it('keeps a non default port as a distinct origin', () => {
    const recording = recordingOf([goto('https://a.test:8443/')], {
      startUrl: 'https://a.test/',
    });
    expect(deriveCertificateOrigins(recording)).toEqual([
      'https://a.test',
      'https://a.test:8443',
    ]);
  });

  it('is empty when only http, blank and invalid urls exist', () => {
    const recording = recordingOf(
      [
        goto('http://a.test'),
        goto(''),
        pageOpened('about:blank'),
        goto('nope'),
      ],
      { startUrl: 'http://a.test' },
    );
    expect(deriveCertificateOrigins(recording)).toEqual([]);
  });

  it('ignores events that carry no url', () => {
    const recording = recordingOf([{ ...BASE, kind: 'reload' }], {
      startUrl: null,
    });
    expect(deriveCertificateOrigins(recording)).toEqual([]);
  });
});
