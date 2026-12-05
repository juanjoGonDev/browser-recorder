import { describe, expect, it } from 'vitest';

import { decodeRunMarker } from '../../../src/replay/domain/run-markers.ts';

const LONG_URL = `https://h.test/${'a'.repeat(2048)}`;

describe('src/replay/domain/run-markers.ts', () => {
  it('decodes a navigation marker and keeps its url whole for the run log to clean', () => {
    const line =
      '::nav {"step":1,"tab":1,"status":200,"method":"POST","url":"https://h.test/login?token=abc#frag","ms":812}';
    expect(decodeRunMarker(line)).toStrictEqual({
      kind: 'navigation',
      step: 1,
      tab: 1,
      status: 200,
      method: 'POST',
      url: 'https://h.test/login?token=abc#frag',
      atMs: 812,
    });
  });

  it('accepts a navigation before the first step', () => {
    const line =
      '::nav {"step":null,"tab":2,"status":404,"method":"GET","url":"about:blank","ms":0}';
    expect(decodeRunMarker(line)).toMatchObject({
      kind: 'navigation',
      step: null,
      tab: 2,
      url: 'about:blank',
    });
  });

  it('decodes a request marker with a status and with a failure', () => {
    const base =
      '"step":1,"tab":1,"type":"script","method":"GET","url":"https://h.test/a.js","ms":830';
    expect(
      decodeRunMarker(`::request {${base},"status":404,"failure":null}`),
    ).toStrictEqual({
      kind: 'request',
      step: 1,
      tab: 1,
      status: 404,
      failure: null,
      resourceType: 'script',
      method: 'GET',
      url: 'https://h.test/a.js',
      atMs: 830,
    });
    expect(
      decodeRunMarker(
        `::request {${base},"status":null,"failure":"net::ERR_FAILED"}`,
      ),
    ).toMatchObject({ status: null, failure: 'net::ERR_FAILED' });
  });

  it('keeps the url of a request marker whole, as only the run log may reduce it', () => {
    const line =
      '::request {"step":1,"tab":1,"status":404,"failure":null,"type":"script","method":"GET","url":"https://h.test/a.js?token=abc#frag","ms":830}';
    expect(decodeRunMarker(line)).toMatchObject({
      kind: 'request',
      url: 'https://h.test/a.js?token=abc#frag',
    });
    const other = line.replace('a.js?token=abc#frag', 'b.js?key=1');
    expect(decodeRunMarker(other)).toMatchObject({
      url: 'https://h.test/b.js?key=1',
    });
  });

  it('keeps the url of a block marker whole', () => {
    expect(
      decodeRunMarker(
        '::block {"step":1,"tab":1,"reason":"status","status":403,"vendor":null,"supportId":null,"url":"https://u:p@h.test/x#MyPass","ms":1}',
      ),
    ).toMatchObject({ kind: 'block', url: 'https://u:p@h.test/x#MyPass' });
  });

  it('decodes a block marker with and without vendor and support ID', () => {
    expect(
      decodeRunMarker(
        '::block {"step":1,"tab":1,"reason":"signature","status":200,"vendor":"F5","supportId":"1234567890123","url":"https://h.test/login","ms":845}',
      ),
    ).toStrictEqual({
      kind: 'block',
      step: 1,
      tab: 1,
      reason: 'signature',
      status: 200,
      vendor: 'F5',
      supportId: '1234567890123',
      url: 'https://h.test/login',
    });
    expect(
      decodeRunMarker(
        '::block {"step":0,"tab":1,"reason":"status","status":429,"vendor":null,"supportId":null,"url":"https://h.test/","ms":1}',
      ),
    ).toMatchObject({ reason: 'status', vendor: null, supportId: null });
  });

  it('decodes an evidence marker', () => {
    expect(
      decodeRunMarker(
        '::evidence {"tab":1,"screenshot":"page-1.png","html":"page-1.html","isHtmlTruncated":true}',
      ),
    ).toStrictEqual({
      kind: 'evidence',
      tab: 1,
      screenshot: 'page-1.png',
      html: 'page-1.html',
      isHtmlTruncated: true,
    });
    expect(
      decodeRunMarker(
        '::evidence {"tab":3,"screenshot":null,"html":"page-3.html","isHtmlTruncated":false}',
      ),
    ).toMatchObject({ screenshot: null, html: 'page-3.html' });
  });

  it.each([
    ['not JSON', '::nav {oops'],
    ['not an object', '::nav [1,2]'],
    ['no payload', '::nav'],
    ['an unknown marker', '::trace {"tab":1}'],
    [
      'a url over 2048 characters',
      `::nav {"step":1,"tab":1,"status":200,"method":"GET","url":"${LONG_URL}","ms":1}`,
    ],
    [
      'a status out of range',
      '::nav {"step":1,"tab":1,"status":99,"method":"GET","url":"https://h.test/","ms":1}',
    ],
    [
      'a tab of zero',
      '::nav {"step":1,"tab":0,"status":200,"method":"GET","url":"https://h.test/","ms":1}',
    ],
    [
      'a method with markup',
      '::nav {"step":1,"tab":1,"status":200,"method":"<b>","url":"https://h.test/","ms":1}',
    ],
    [
      'a negative step',
      '::nav {"step":-1,"tab":1,"status":200,"method":"GET","url":"https://h.test/","ms":1}',
    ],
    [
      'a failure text with a line break',
      '::request {"step":1,"tab":1,"status":null,"failure":"a\\nb","type":"script","method":"GET","url":"https://h.test/","ms":1}',
    ],
    [
      'an unknown block reason',
      '::block {"step":1,"tab":1,"reason":"vibes","status":403,"vendor":null,"supportId":null,"url":"https://h.test/","ms":1}',
    ],
    [
      'a support ID with markup',
      '::block {"step":1,"tab":1,"reason":"signature","status":200,"vendor":"F5","supportId":"<script>","url":"https://h.test/","ms":1}',
    ],
    [
      'a support ID over 64 characters',
      `::block {"step":1,"tab":1,"reason":"signature","status":200,"vendor":"F5","supportId":"${'9'.repeat(65)}","url":"https://h.test/","ms":1}`,
    ],
    [
      'a vendor with markup',
      '::block {"step":1,"tab":1,"reason":"signature","status":200,"vendor":"F5<","supportId":null,"url":"https://h.test/","ms":1}',
    ],
    [
      'an evidence name outside the folder',
      '::evidence {"tab":1,"screenshot":"../page-1.png","html":null,"isHtmlTruncated":false}',
    ],
    [
      'an evidence name with a wrong extension',
      '::evidence {"tab":1,"screenshot":"page-1.exe","html":null,"isHtmlTruncated":false}',
    ],
    [
      'an evidence name with four digits',
      '::evidence {"tab":1,"screenshot":"page-1234.png","html":null,"isHtmlTruncated":false}',
    ],
    [
      'a png named as html',
      '::evidence {"tab":1,"screenshot":"page-1.html","html":null,"isHtmlTruncated":false}',
    ],
  ])('rejects %s', (_title, line) => {
    expect(decodeRunMarker(line)).toBeNull();
  });
});
