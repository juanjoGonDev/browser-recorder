import { describe, expect, it } from 'vitest';

import {
  cleanLogText,
  cleanLogUrl,
} from '../../../src/replay-run-log/domain/clean-log-text.ts';
import { fillEvent, logOf, typed } from '../../support/redaction-rig.ts';

const HOOK = 'https://hooks.test/services/T000/B000/XXXXSECRETXXXX';

describe('src/replay-run-log/domain/clean-log-text.ts typed values that look like URLs', () => {
  it('blanks a value that ends in wrapper punctuation', () => {
    expect(
      cleanLogText('fill failed for MyPass://word!', typed('MyPass://word!')),
    ).toBe('fill failed for [redacted]');
    expect(
      cleanLogText(
        'fill failed for Hunter2://secret;',
        typed('Hunter2://secret;'),
      ),
    ).toBe('fill failed for [redacted]');
  });

  it('blanks a value whose head is not a scheme character', () => {
    expect(cleanLogText('error Pa$$w0rd://x end', typed('Pa$$w0rd://x'))).toBe(
      'error [redacted] end',
    );
    expect(
      cleanLogText('stderr: hunter2_secret://k', typed('hunter2_secret://k')),
    ).toBe('stderr: [redacted]');
    expect(cleanLogText('error P@ss://w0rd end', typed('P@ss://w0rd'))).toBe(
      'error [redacted] end',
    );
  });

  it.each(['?x=1', ':443', '#f', ''])(
    'blanks a typed web URL whose reduction rewrites it (%j)',
    (rewrite) => {
      const value =
        rewrite === ':443'
          ? HOOK.replace('.test/', '.test:443/')
          : HOOK + rewrite;
      const cleaned = cleanLogText(`error ${value} end`, typed(value));
      expect(cleaned).toBe('error [redacted] end');
    },
  );

  it('blanks the reduced form of a typed URL in a logged navigation', () => {
    const log = logOf([fillEvent(`${HOOK}?x=1`)], {
      navigations: {
        entries: [
          { step: 0, tab: 0, status: 200, method: 'GET', url: HOOK, atMs: 0 },
        ],
        droppedCount: 0,
      },
      errorMessage: `fill failed for ${HOOK}?x=1`,
    });
    expect(JSON.stringify(log)).not.toContain('XXXXSECRETXXXX');
  });

  it('blanks every piece a value overlaps, across the separators', () => {
    expect(
      cleanLogText(
        'at https://site.test/cb?code=SECRET#f',
        typed('site.test/cb?code'),
      ),
    ).toBe('at https://[redacted].[redacted]/[redacted]');
  });

  it('ignores a value inside the query, fragment or credentials a URL loses', () => {
    const text = 'at https://us3r:pw@site.test/cb?code=SECRET#f';
    expect(cleanLogText(text, typed('code=SECRET'))).toBe(
      'at https://site.test/cb',
    );
    expect(cleanLogText(text, typed('us3r:pw'))).toBe(
      'at https://site.test/cb',
    );
  });

  it('keeps a plain URL that no value touches', () => {
    expect(
      cleanLogText('see http://shop.test/a?k=v#f', typed('unrelated')),
    ).toBe('see http://shop.test/a');
  });

  it('never keeps the credentials of a URL nested in a path a value touches', () => {
    const text = 'at https://a.test/r/https://user:pw@b.test/x?k=SECRET';
    const cleaned = cleanLogText(text, typed('https://user'));
    expect(cleaned).not.toMatch(/pw@|SECRET|user/u);
  });

  it('checks the runs a URL forms with the free text around it', () => {
    expect(
      cleanLogText(
        'Blocked by the site at https://shop.test/p/KZ@!',
        typed('KZ@!#m\u03a9Vn#\u03c2'),
      ),
    ).toBe('Blocked by the site at https://shop.test/p/[redacted]!');
    expect(
      cleanLogText(
        "at https://shop.test/p/.%F0%9D%92%B3~'! end",
        typed(".\u{1d4b3}~'!?,?Y"),
      ),
    ).toBe("at https://shop.test/p/[redacted]'! end");
    expect(cleanLogText('x ab!https://a.test/ y', typed('ab!https-more'))).toBe(
      'x ab![url] y',
    );
  });

  it('checks a run from the text before a URL into its scheme', () => {
    expect(cleanLogText('x ab!https://a.test/ y', typed('zab!h'))).toBe(
      'x ab![url] y',
    );
  });

  it('turns a URL into a marker when a run touches no piece of it', () => {
    expect(cleanLogText('see https://a.test/ ok!', typed('Q/ ok'))).toBe(
      'see [url] ok!',
    );
  });

  it('blanks a value that writing a control character as a dot forms', () => {
    expect(cleanLogText('error ab\u001bcd end', typed('ab\u00b7cd'))).toBe(
      'error [redacted] end',
    );
  });

  it('keeps the whitespace of a value that is too short without it', () => {
    expect(cleanLogUrl('https://shop.test/p/%20J~K', typed(' J~K'))).toBe(
      'https://shop.test/p/[redacted]',
    );
    expect(
      cleanLogText('GET https://shop.test/p/QJ) 500', typed('QJ) \n')),
    ).toBe('GET https://shop.test/p/[redacted]500');
    expect(cleanLogText('error: J~K end', typed(' J~K'))).toBe(
      'error:[redacted] end',
    );
  });

  it('keeps the whitespace of a value that folds too short without it', () => {
    expect(cleanLogText('x K\u{1d4b3}% y', typed(' K\u{1d4b3}%'))).toBe(
      'x[redacted] y',
    );
    expect(
      cleanLogText('at h#\u{1d4b3}m ttps: end', typed('#\u{1d4b3}m ')),
    ).toBe('at h[redacted]ttps: end');
  });

  it('blanks a path segment and keeps the rest of the URL', () => {
    expect(
      cleanLogText(
        'go https://shop.test/a/s3cret-Value/z?q=1',
        typed('s3cret-Value'),
      ),
    ).toBe('go https://shop.test/a/[redacted]/z');
  });

  it('blanks a value that ends inside a longer value whose match then breaks', () => {
    expect(
      cleanLogText(
        'login failed for Xs3cr3t-Value-mo!',
        typed('Xs3cr3t-Value-more', 's3cr3t-Value'),
      ),
    ).toBe('login failed for X[redacted]-mo!');
  });

  it('keeps the host label case', () => {
    expect(cleanLogText('https://mail.example.test/inbox', typed('mail'))).toBe(
      'https://[redacted].example.test/inbox',
    );
  });
});

describe('src/replay-run-log/domain/clean-log-text.ts typed values in a host', () => {
  it.each([
    {
      text: 'see https://MAIL.example.test/inbox end',
      value: 'mail',
      cleaned: 'see https://[redacted].example.test/inbox end',
    },
    {
      text: 'see https://café-secret.test/x end',
      value: 'Café-Secret',
      cleaned: 'see https://[redacted].test/x end',
    },
  ])(
    'blanks the label of $text that $value touches, as written out',
    ({ text, value, cleaned }) => {
      expect(cleanLogText(text, typed(value))).toBe(cleaned);
    },
  );

  it.each([
    [
      'see https://0xDEADBEEF/x end',
      'deadbeef',
      'see https://222.173.190.239/x end',
    ],
    ['see https://1.0x7f/x end', '0x7f', 'see https://1.0.0.127/x end'],
  ])(
    'writes the numbers of an IPv4 host %j, which hold no run of %j',
    (text, value, cleaned) => {
      expect(cleanLogText(text, typed(value))).toBe(cleaned);
    },
  );

  it('blanks the IDNA form of a typed value that a browser shows in a host', () => {
    expect(
      cleanLogText(
        'see https://xn--caf-secret-d7a.test/x end',
        typed('Café-Secret'),
      ),
    ).toBe('see https://[redacted].test/x end');
  });
});

describe('src/replay-run-log/domain/clean-log-text.ts case folding', () => {
  it.each([
    ['µ-sensor-1', 'Μ-SENSOR-1'],
    ['ıstanbul-Pw', 'ISTANBUL-PW'],
    ['ᲀolk-Secret', 'ВOLK-SECRET'],
    ['Straße-Admin1', 'STRASSE-ADMIN1'],
    ['Weiß-Kennwort', 'WEISS-KENNWORT'],
    ['inci-secret', 'İNCİ-SECRET'],
    ['İnci-Secret', 'i\u0307nci-secret'],
  ])('blanks %s quoted in upper case as %s', (value, quoted) => {
    expect(cleanLogText(`error ${quoted} end`, typed(value))).toBe(
      'error [redacted] end',
    );
  });

  it('blanks a value whose surrounding whitespace the echo left out', () => {
    expect(cleanLogText('searched nW22eemW3W.', typed(' nW22eemW3W \n'))).toBe(
      'searched [redacted].',
    );
  });
});
