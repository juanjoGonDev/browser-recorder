import { describe, expect, it } from 'vitest';

import { parseRecording } from '../../../src/script-library/domain/parse-recording.ts';
import { MAX_BRANCH_DEPTH } from '../../../src/shared/domain/condition.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';
import {
  ACCEPT_TARGET,
  clickAt,
  visibleIf,
} from '../../support/tui-fixtures.ts';

function goto(): RecordingEvent {
  return { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://x.test/' };
}

const LEGACY_VIEWPORT = { width: 800, height: 600 };

function roundTrip(): unknown {
  return JSON.parse(JSON.stringify(BASIC_RECORDING));
}

function withField(field: string, value: unknown): unknown {
  return { ...(roundTrip() as Record<string, unknown>), [field]: value };
}

function withoutFields(...fields: string[]): Record<string, unknown> {
  const copy = { ...(roundTrip() as Record<string, unknown>) };
  for (const field of fields) Reflect.deleteProperty(copy, field);
  return copy;
}

/** What a schema version 1 `recording.json` looked like before browsers. */
function legacyFile(): Record<string, unknown> {
  return {
    ...withoutFields('display', 'browser'),
    schemaVersion: 1,
    viewport: LEGACY_VIEWPORT,
  };
}

describe('parseRecording', () => {
  it('returns a valid recording unchanged', () => {
    expect(parseRecording(roundTrip())).toEqual(BASIC_RECORDING);
  });

  it('names an unsupported schema version and says to update', () => {
    expect(() => parseRecording(withField('schemaVersion', 4))).toThrow(
      /unsupported schemaVersion 4.*reads 1 to 3.*update browser-recorder/i,
    );
  });

  it('keeps a recorded browser, mode and source profile', () => {
    const browser = {
      browserId: 'brave',
      profileMode: 'copy-of-real',
      sourceProfile: 'Profile 2',
    };
    expect(parseRecording(withField('browser', browser)).browser).toEqual(
      browser,
    );
  });

  it('reads a version 1 file as an emulated display on the bundled browser', () => {
    expect(parseRecording(legacyFile())).toEqual({
      ...BASIC_RECORDING,
      display: { kind: 'emulated', ...LEGACY_VIEWPORT },
      browser: {
        browserId: 'bundled',
        profileMode: 'ephemeral',
        sourceProfile: null,
      },
    });
  });

  it('does not change the object it was given while migrating', () => {
    const file = legacyFile();
    const before = structuredClone(file);
    parseRecording(file);
    expect(file).toEqual(before);
  });

  it('requires the display and the browser in a version 2 file', () => {
    expect(() => parseRecording(withoutFields('display'))).toThrow(/display/);
    expect(() => parseRecording(withoutFields('browser'))).toThrow(/browser/);
  });

  it('rejects content that is not an object', () => {
    expect(() => parseRecording(null)).toThrow(/object/);
    expect(() => parseRecording([])).toThrow(/object/);
    expect(() => parseRecording('x')).toThrow(/object/);
  });

  it.each([
    ['name', 5],
    ['slug', null],
    ['createdAt', 1],
    ['durationMs', 'long'],
    ['status', 'half'],
    ['startUrl', 3],
    ['display', { kind: 'window', width: 1 }],
    ['display', { kind: 'huge', width: 1, height: 1 }],
    [
      'browser',
      { browserId: 'brave', profileMode: 'shared', sourceProfile: null },
    ],
    ['browser', { browserId: 7, profileMode: 'managed', sourceProfile: null }],
    [
      'browser',
      { browserId: 'brave', profileMode: 'managed', sourceProfile: 3 },
    ],
    ['events', {}],
  ])('rejects a bad %s', (field, value) => {
    expect(() => parseRecording(withField(field, value))).toThrow(
      new RegExp(field),
    );
  });

  it('accepts a null start URL', () => {
    expect(parseRecording(withField('startUrl', null)).startUrl).toBeNull();
  });

  it('rejects an event without a kind or offset', () => {
    expect(() =>
      parseRecording(withField('events', [{ kind: 'click' }])),
    ).toThrow(/events\[0\]/);
    expect(() =>
      parseRecording(withField('events', [{ offsetMs: 1 }])),
    ).toThrow(/events\[0\]/);
  });

  describe('conditions', () => {
    const click = clickAt(2000, 'Accept');

    function withEvents(events: readonly unknown[], version = 3): unknown {
      return {
        ...(withField('events', events) as object),
        schemaVersion: version,
      };
    }

    function withPredicate(predicate: unknown, windowMs = 5000): unknown {
      const step = visibleIf(1000, [click]);
      return withEvents([{ ...step, condition: { predicate, windowMs } }]);
    }

    function nested(levels: number): RecordingEvent {
      return levels === 1
        ? visibleIf(1000, [click])
        : visibleIf(1000, [], [nested(levels - 1)]);
    }

    const target = ACCEPT_TARGET;
    const text = (extra: object): object => ({
      kind: 'text',
      target,
      source: { kind: 'text' },
      operator: 'contains',
      value: { kind: 'literal', text: 'Cookies' },
      isCaseSensitive: true,
      ...extra,
    });
    const date = (range: unknown, extra: object = {}): object => ({
      kind: 'date',
      target,
      source: { kind: 'attribute', name: 'datetime' },
      formats: ['iso', 'd MMMM yyyy'],
      range,
      ...extra,
    });

    it('reads nested conditions and marks the recording version 3', () => {
      const events = [goto(), nested(MAX_BRANCH_DEPTH)];
      const parsed = parseRecording(
        JSON.parse(JSON.stringify(withEvents(events, 2))),
      );
      expect(parsed.schemaVersion).toBe(3);
      expect(parsed.events).toEqual(events);
    });

    it('reads every predicate kind and value reference', () => {
      const predicate = {
        kind: 'all',
        predicates: [
          {
            kind: 'not',
            predicate: { kind: 'element', target, state: 'hidden' },
          },
          text({
            operator: 'matches',
            value: { kind: 'literal', text: '^Coo' },
          }),
          {
            kind: 'url',
            operator: 'equals',
            value: { kind: 'literal', text: 'https://x.test/' },
            isCaseSensitive: false,
          },
          {
            kind: 'count',
            target,
            comparison: '>=',
            value: { kind: 'literal', number: 2 },
          },
          {
            kind: 'number',
            target,
            source: { kind: 'value' },
            comparison: '<',
            value: { kind: 'literal', number: 1.5 },
          },
          date({ kind: 'on-or-after', date: { kind: 'relative', days: -3 } }),
          date({
            kind: 'between',
            from: { kind: 'absolute', date: '2026-12-01' },
            to: { kind: 'absolute', date: '2026-12-31' },
          }),
          {
            kind: 'any',
            predicates: [{ kind: 'element', target, state: 'enabled' }],
          },
        ],
      };
      const parsed = parseRecording(withPredicate(predicate, 0));
      expect(parsed.events[0]).toHaveProperty('condition', {
        predicate,
        windowMs: 0,
      });
    });

    it.each(['(\\d+-)?\\d+', '(?:ab)+', '[(a+)+]', '(a{2})+', '^Coo'])(
      'accepts and keeps the bounded pattern %s',
      (pattern) => {
        const predicate = text({
          operator: 'matches',
          value: { kind: 'literal', text: pattern },
        });
        const parsed = parseRecording(withPredicate(predicate));
        expect(parsed.events[0]).toHaveProperty(
          'condition.predicate',
          predicate,
        );
      },
    );

    it.each(['(.|\\s)*Total$', '(\\d|\\d\\d)*$', '(a|a)+$', '(.*a){12}$'])(
      'refuses the pattern %s, which can backtrack without end',
      (pattern) => {
        const file = withPredicate(
          text({
            operator: 'matches',
            value: { kind: 'literal', text: pattern },
          }),
        );
        expect(() => parseRecording(file)).toThrow(/predicate\.value\.text/u);
      },
    );

    it('keeps version 2 for a version 3 file without a condition', () => {
      expect(parseRecording(withEvents([goto()])).schemaVersion).toBe(2);
    });

    it.each(['page1; process.exit(1)', 'page', 'Page1', '`page1`', 'page1\n'])(
      'refuses the page id %j before it can reach generated code',
      (pageId) => {
        const step = { ...goto(), pageId } as unknown as RecordingEvent;
        expect(() => parseRecording(withEvents([step]))).toThrow(
          /events\[0\]\.pageId.*page/u,
        );
        const nestedStep = visibleIf(1000, [step], []);
        expect(() => parseRecording(withEvents([nestedStep]))).toThrow(
          /events\[0\]\.then\[0\]\.pageId/u,
        );
      },
    );

    it('refuses a tab that only one branch opens and a later step uses', () => {
      const popup: RecordingEvent = {
        kind: 'page-opened',
        offsetMs: 5,
        pageId: 'page2',
        openerPageId: 'page1',
        cause: 'user',
        url: 'https://x.test/',
      };
      const later: RecordingEvent = { ...clickAt(20), pageId: 'page2' };
      const file = withEvents([goto(), visibleIf(1000, [popup], []), later]);
      expect(() => parseRecording(file)).toThrow(
        /Step 4.*tab 2.*only one branch/u,
      );
      const together = withEvents([
        goto(),
        visibleIf(1000, [popup, later], []),
      ]);
      expect(() => parseRecording(together)).not.toThrow();
    });

    it('refuses an if nested deeper than the limit', () => {
      expect(() =>
        parseRecording(withEvents([nested(MAX_BRANCH_DEPTH + 1)])),
      ).toThrow(/events\[0\]\.else\[0\].*nested.*4/);
    });

    it('validates the base fields of steps inside branches', () => {
      const step = visibleIf(1000, [click], [{ kind: 'click' }] as never);
      expect(() => parseRecording(withEvents([step]))).toThrow(
        /events\[0\]\.else\[0\] must be an event/,
      );
    });

    it.each([
      [
        'condition.windowMs',
        withPredicate({ kind: 'element', target, state: 'visible' }, 70_000),
      ],
      [
        'predicate.state',
        withPredicate({ kind: 'element', target, state: 'shown' }),
      ],
      ['predicate.kind', withPredicate({ kind: 'xpath' })],
      [
        'predicate.target',
        withPredicate({ kind: 'element', target: {}, state: 'visible' }),
      ],
      [
        'predicate.value.text',
        withPredicate(
          text({ value: { kind: 'literal', text: 'x'.repeat(501) } }),
        ),
      ],
      [
        'predicate.value.name must be a declared input, not "x"',
        withPredicate(text({ value: { kind: 'input', name: 'x' } })),
      ],
      [
        'predicate.value.kind must be literal for matches',
        withPredicate(
          text({ operator: 'matches', value: { kind: 'input', name: 'x' } }),
        ),
      ],
      [
        'predicate.value.text',
        withPredicate(
          text({ operator: 'matches', value: { kind: 'literal', text: '(' } }),
        ),
      ],
      [
        'predicate.value.text',
        withPredicate(
          text({
            operator: 'matches',
            value: { kind: 'literal', text: '(a+)+$' },
          }),
        ),
      ],
      [
        'predicate.source.name',
        withPredicate(
          text({ source: { kind: 'attribute', name: 'on click' } }),
        ),
      ],
      [
        'predicate.formats',
        withPredicate(
          date(
            { kind: 'on', date: { kind: 'relative', days: 0 } },
            { formats: [] },
          ),
        ),
      ],
      [
        'predicate.formats[0]',
        withPredicate(
          date(
            { kind: 'on', date: { kind: 'relative', days: 0 } },
            { formats: ['yy'] },
          ),
        ),
      ],
      [
        'predicate.range.date.date',
        withPredicate(
          date({ kind: 'on', date: { kind: 'absolute', date: '2026-02-30' } }),
        ),
      ],
      [
        'predicate.range.date.days',
        withPredicate(
          date({ kind: 'on', date: { kind: 'relative', days: 4000 } }),
        ),
      ],
      [
        'predicate.range.to',
        withPredicate(
          date({
            kind: 'between',
            from: { kind: 'absolute', date: '2026-12-31' },
            to: { kind: 'absolute', date: '2026-12-01' },
          }),
        ),
      ],
      [
        'predicate.range.to',
        withPredicate(
          date({
            kind: 'between',
            from: { kind: 'relative', days: 3 },
            to: { kind: 'relative', days: 0 },
          }),
        ),
      ],
      ['predicate.predicates', withPredicate({ kind: 'any', predicates: [] })],
      [
        'predicate.predicates',
        withPredicate({
          kind: 'all',
          predicates: Array.from({ length: 9 }, () => ({
            kind: 'element',
            target,
            state: 'exists',
          })),
        }),
      ],
      [
        'predicate.predicate.predicate.predicate.predicate',
        withPredicate({
          kind: 'not',
          predicate: {
            kind: 'not',
            predicate: {
              kind: 'not',
              predicate: {
                kind: 'not',
                predicate: {
                  kind: 'not',
                  predicate: { kind: 'element', target, state: 'exists' },
                },
              },
            },
          },
        }),
      ],
      ['events[0].then', withEvents([{ ...visibleIf(1000, []), then: null }])],
    ])('names %s when it is invalid', (field, file) => {
      expect(() => parseRecording(file)).toThrow(field);
    });
  });

  describe('inputs', () => {
    const fromInput = {
      name: 'from',
      type: 'date',
      isRequired: false,
      default: { kind: 'relative', days: 1 },
    };
    const fillFrom = {
      ...BASIC_RECORDING.events[5],
      value: { kind: 'input', name: 'from', format: 'dd/MM/yyyy' },
    };

    function fileWith(fields: object): Record<string, unknown> {
      return { ...(roundTrip() as Record<string, unknown>), ...fields };
    }

    it('reads the declarations before the steps and writes version 3', () => {
      const parsed = parseRecording(
        fileWith({ schemaVersion: 2, inputs: [fromInput], events: [fillFrom] }),
      );
      expect(parsed.schemaVersion).toBe(3);
      expect(parsed.inputs).toEqual([fromInput]);
      expect(Object.keys(parsed).slice(-2)).toEqual(['inputs', 'events']);
    });

    it('writes version 3 for a template even without inputs', () => {
      const template = { kind: 'template', text: 'literal {{braces}}' };
      const parsed = parseRecording(
        fileWith({ events: [{ ...fillFrom, value: template }] }),
      );
      expect(parsed.schemaVersion).toBe(3);
      expect(parsed).not.toHaveProperty('inputs');
    });

    it('keeps the bytes of a recording without inputs', () => {
      const text = JSON.stringify(BASIC_RECORDING, null, 2);
      const parsed = parseRecording(JSON.parse(text));
      expect(JSON.stringify(parsed, null, 2)).toBe(text);
    });

    it('refuses a reference to an input that is not declared', () => {
      const file = fileWith({
        inputs: [fromInput],
        events: [fillFrom, fillFrom],
      });
      const misnamed = {
        ...fillFrom,
        value: { kind: 'input', name: 'form' },
      };
      expect(() =>
        parseRecording({ ...file, events: [fillFrom, misnamed] }),
      ).toThrow('events[1].value.name must be a declared input, not "form"');
    });

    it('refuses a fill whose value is neither text nor a source', () => {
      const file = fileWith({ events: [{ ...fillFrom, value: 3 }] });
      expect(() => parseRecording(file)).toThrow(/events\[0\]\.value must be/u);
    });

    it('refuses a bad declaration by its path', () => {
      const file = fileWith({ inputs: [{ ...fromInput, isRequired: true }] });
      expect(() => parseRecording(file)).toThrow('inputs[0].default');
    });
  });

  describe('certificate requests', () => {
    it('round-trips the requested origins in order', () => {
      const parsed = parseRecording(
        withField('certificateRequests', [
          'https://a.test',
          'https://b.test:8443',
        ]),
      );
      expect(parsed.certificateRequests).toEqual([
        'https://a.test',
        'https://b.test:8443',
      ]);
    });

    it('reads a legacy file as valid with no requests and no key', () => {
      const parsed = parseRecording(roundTrip());
      expect('certificateRequests' in parsed).toBe(false);
      expect(parsed).toEqual(BASIC_RECORDING);
    });

    it.each([
      ['a string', 'https://a.test'],
      ['a number', 3],
      ['an object', { 0: 'https://a.test' }],
    ])('never invalidates the recording for %s', (_label, value) => {
      const parsed = parseRecording(withField('certificateRequests', value));
      expect('certificateRequests' in parsed).toBe(false);
    });

    it('drops bad entries and keeps the rest', () => {
      const parsed = parseRecording(
        withField('certificateRequests', [
          'https://a.test',
          7,
          'http://b.test',
          'HTTPS://C.test:443/x',
        ]),
      );
      expect(parsed.certificateRequests).toEqual([
        'https://a.test',
        'https://c.test',
      ]);
    });

    it.each([[[]], [[7, 'http://a.test', 'nope']]])(
      'leaves the key absent when %j cleans to nothing',
      (value) => {
        const parsed = parseRecording(withField('certificateRequests', value));
        expect('certificateRequests' in parsed).toBe(false);
      },
    );

    it('keeps the requests next to an assignment', () => {
      const parsed = parseRecording({
        ...(withField('certificateRequests', ['https://c.test']) as Record<
          string,
          unknown
        >),
        certificate: { id: 'c1', origins: ['https://a.test'] },
      });
      expect(parsed.certificate).toEqual({
        id: 'c1',
        origins: ['https://a.test'],
      });
      expect(parsed.certificateRequests).toEqual(['https://c.test']);
    });
  });
  describe('dialog steps', () => {
    const dialog = (pageId: string, rest: Record<string, unknown> = {}) => ({
      kind: 'dialog',
      offsetMs: 1,
      pageId,
      dialogType: 'confirm',
      message: 'Sure?',
      action: 'accept',
      promptText: null,
      ...rest,
    });

    function readDialogs(events: readonly unknown[]): unknown[] {
      const raw = withField('events', events) as Record<string, unknown>;
      return parseRecording(raw).events.filter(
        (event) => event.kind === 'dialog',
      );
    }

    it('numbers dialogs of an old file per page in order', () => {
      const events = readDialogs([
        dialog('page1'),
        dialog('page2'),
        dialog('page1'),
      ]);
      expect(events).toMatchObject([
        { pageId: 'page1', ordinal: 1, defaultValue: '' },
        { pageId: 'page2', ordinal: 1, defaultValue: '' },
        { pageId: 'page1', ordinal: 2, defaultValue: '' },
      ]);
    });

    it('keeps a stored ordinal and default value', () => {
      const [event] = readDialogs([
        dialog('page1', { ordinal: 4, defaultValue: 'x' }),
      ]);
      expect(event).toMatchObject({ ordinal: 4, defaultValue: 'x' });
    });

    it.each([0, -1, 1.5, '2'])('refuses the ordinal %j', (ordinal) => {
      expect(() => readDialogs([dialog('page1', { ordinal })])).toThrow(
        /events\[0\]\.ordinal/u,
      );
    });

    it('writes version 3 only when a dialog has no answer', () => {
      const answered = withField('events', [dialog('page1')]);
      const unanswered = withField('events', [
        dialog('page1', { action: null }),
      ]);
      expect(parseRecording(answered).schemaVersion).toBe(2);
      expect(parseRecording(unanswered).schemaVersion).toBe(3);
    });
  });
});
