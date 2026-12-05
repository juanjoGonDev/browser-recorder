import { describe, expect, it } from 'vitest';

import { parseCertificateAssignment } from '../../../src/script-library/domain/parse-certificate-assignment.ts';
import { parseRecording } from '../../../src/script-library/domain/parse-recording.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';

function distinctOrigins(count: number): string[] {
  return Array.from(
    { length: count },
    (_unused, index) => `https://h${String(index)}.test`,
  );
}

function recordingWith(certificate: unknown): unknown {
  return { ...JSON.parse(JSON.stringify(BASIC_RECORDING)), certificate };
}

describe('parseCertificateAssignment', () => {
  it('keeps the id and the origins in order', () => {
    const assignment = {
      id: 'c1',
      origins: ['https://a.test', 'https://b.test:8443'],
    };
    expect(parseCertificateAssignment(assignment)).toEqual(assignment);
  });

  it('accepts exactly 32 origins and an id of 64 characters', () => {
    const id = 'a'.repeat(64);
    expect(
      parseCertificateAssignment({ id, origins: distinctOrigins(32) }).origins,
    ).toHaveLength(32);
  });

  it.each([
    ['not an object', 'c1'],
    ['an array', []],
    ['no id', { origins: ['https://a.test'] }],
    ['an id with a slash', { id: 'a/b', origins: ['https://a.test'] }],
    ['an empty id', { id: '', origins: ['https://a.test'] }],
    ['a 65 character id', { id: 'a'.repeat(65), origins: ['https://a.test'] }],
    ['origins not an array', { id: 'c1', origins: 'https://a.test' }],
    ['an empty origins list', { id: 'c1', origins: [] }],
    ['a non string origin', { id: 'c1', origins: [3] }],
    ['an http origin', { id: 'c1', origins: ['http://a.test'] }],
    ['a non normalized origin', { id: 'c1', origins: ['https://A.test/x'] }],
    ['a wildcard origin', { id: 'c1', origins: ['https://*.corp.test'] }],
    ['33 origins', { id: 'c1', origins: distinctOrigins(33) }],
  ])('refuses %s', (_title, value) => {
    expect(() => parseCertificateAssignment(value)).toThrow(
      /Invalid recording: certificate/u,
    );
  });
});

describe('parseRecording certificate', () => {
  it('has no certificate field on a legacy file', () => {
    const parsed = parseRecording(JSON.parse(JSON.stringify(BASIC_RECORDING)));
    expect('certificate' in parsed).toBe(false);
  });

  it('round trips an assignment through JSON', () => {
    const certificate = { id: 'c1', origins: ['https://a.test'] };
    const parsed = parseRecording(recordingWith(certificate));
    expect(parsed.certificate).toEqual(certificate);
  });

  it('drops unknown keys so no label or fingerprint survives', () => {
    const parsed = parseRecording(
      recordingWith({
        id: 'c1',
        origins: ['https://a.test'],
        label: 'FNMT',
        fingerprint: 'AA',
      }),
    );
    expect(parsed.certificate).toEqual({
      id: 'c1',
      origins: ['https://a.test'],
    });
  });

  it('rejects a recording whose assignment is invalid', () => {
    expect(() =>
      parseRecording(recordingWith({ id: 'c1', origins: [] })),
    ).toThrow(/certificate/u);
  });
});
