import { describe, expect, it } from 'vitest';

import { parseProgressLine } from '../../../src/replay/domain/parse-progress-line.ts';

describe('parseProgressLine', () => {
  it('parses a step marker with its elapsed time', () => {
    expect(parseProgressLine('::step 3 1250')).toEqual({
      kind: 'step',
      index: 3,
      elapsedMs: 1250,
    });
  });

  it('parses a step marker without an elapsed time', () => {
    expect(parseProgressLine('::step 0')).toEqual({
      kind: 'step',
      index: 0,
      elapsedMs: null,
    });
  });

  it('treats a non-numeric step index as noise', () => {
    expect(parseProgressLine('::step abc')).toEqual({
      kind: 'log',
      text: '::step abc',
    });
    expect(parseProgressLine('::step -1 5')).toEqual({
      kind: 'log',
      text: '::step -1 5',
    });
  });

  it('parses done with and without elapsed time', () => {
    expect(parseProgressLine('::done 9000')).toEqual({
      kind: 'done',
      elapsedMs: 9000,
    });
    expect(parseProgressLine('::done')).toEqual({
      kind: 'done',
      elapsedMs: null,
    });
  });

  it('parses an error with a JSON string message and a step index', () => {
    expect(parseProgressLine('::error 4 "locator \\"#a\\" not found"')).toEqual(
      { kind: 'error', index: 4, message: 'locator "#a" not found' },
    );
  });

  it('maps the dash index to null', () => {
    expect(parseProgressLine('::error - "boom"')).toEqual({
      kind: 'error',
      index: null,
      message: 'boom',
    });
  });

  it('falls back to the raw text when the error message is not JSON', () => {
    expect(parseProgressLine('::error 2 not json')).toEqual({
      kind: 'error',
      index: 2,
      message: 'not json',
    });
  });

  it('parses a warning with a JSON string message', () => {
    expect(
      parseProgressLine('::warn "Stopped waiting \\"now\\" for 2 requests"'),
    ).toEqual({
      kind: 'warning',
      message: 'Stopped waiting "now" for 2 requests',
    });
  });

  it('falls back to the raw text when the warning is not JSON', () => {
    expect(parseProgressLine('::warn plain words')).toEqual({
      kind: 'warning',
      message: 'plain words',
    });
  });

  it('keeps a bare warn marker without text as a log line', () => {
    expect(parseProgressLine('::warn')).toEqual({
      kind: 'log',
      text: '::warn',
    });
  });

  it('reports ordinary output as a log line', () => {
    expect(parseProgressLine('hello world')).toEqual({
      kind: 'log',
      text: 'hello world',
    });
  });
});

describe('parseProgressLine run markers', () => {
  it('parses a navigation marker into a navigation message', () => {
    expect(
      parseProgressLine(
        '::nav {"step":1,"tab":1,"status":200,"method":"GET","url":"https://h.test/a?x=1","ms":5}',
      ),
    ).toEqual({
      kind: 'navigation',
      step: 1,
      tab: 1,
      status: 200,
      method: 'GET',
      url: 'https://h.test/a?x=1',
      atMs: 5,
    });
  });

  it('parses block and evidence markers', () => {
    expect(
      parseProgressLine(
        '::block {"step":1,"tab":1,"reason":"status","status":403,"vendor":null,"supportId":null,"url":"https://h.test/","ms":5}',
      ),
    ).toMatchObject({ kind: 'block', status: 403 });
    expect(
      parseProgressLine(
        '::evidence {"tab":1,"screenshot":"page-1.png","html":null,"isHtmlTruncated":false}',
      ),
    ).toMatchObject({ kind: 'evidence', screenshot: 'page-1.png' });
  });

  it('turns an invalid marker payload into a log line', () => {
    expect(parseProgressLine('::nav {not json')).toEqual({
      kind: 'log',
      text: '::nav {not json',
    });
    expect(
      parseProgressLine(
        '::evidence {"tab":1,"screenshot":"../x.png","html":null,"isHtmlTruncated":false}',
      ).kind,
    ).toBe('log');
  });

  it('parses the start of an iteration with the body it runs', () => {
    expect(parseProgressLine('::iter 4 2 5 6')).toEqual({
      kind: 'iteration',
      step: 4,
      iteration: 2,
      first: 5,
      last: 6,
    });
  });

  it('parses pause and resume handoff markers', () => {
    expect(parseProgressLine('::pause 4')).toEqual({
      kind: 'pause',
      step: 4,
    });
    expect(parseProgressLine('::resume 4')).toEqual({
      kind: 'resume',
      step: 4,
    });
  });

  it('parses the candidate a pick chose, counted from one', () => {
    expect(parseProgressLine('::pick 7 3 12')).toEqual({
      kind: 'pick',
      step: 7,
      position: 3,
      scanned: 12,
    });
  });

  it('parses both reasons for a not-found outcome', () => {
    expect(parseProgressLine('::none 7 none-found')).toEqual({
      kind: 'none',
      step: 7,
      reason: 'none-found',
    });
    expect(parseProgressLine('::none 4 exhausted')).toEqual({
      kind: 'none',
      step: 4,
      reason: 'exhausted',
    });
  });

  it.each([
    '::iter 4 2 5',
    '::pick 7 x 12',
    '::none 7 gone',
    '::none x exhausted',
  ])('treats %s as noise', (line) => {
    expect(parseProgressLine(line)).toEqual({ kind: 'log', text: line });
  });

  it('keeps the JSON of an inspection verbatim, spaces included', () => {
    const json = '{"url":"https://x.test/a b","groups":[]}';

    expect(parseProgressLine(`::inspect ${json}`)).toEqual({
      kind: 'inspection',
      json,
    });
  });

  it('does not take a bare ::inspect for an inspection', () => {
    expect(parseProgressLine('::inspect')).toEqual({
      kind: 'log',
      text: '::inspect',
    });
  });

  describe('dialog asks', () => {
    it('reads the id, type, text and default value of a dialog', () => {
      const json = JSON.stringify({
        dialogType: 'prompt',
        message: 'Name?',
        defaultValue: 'Ana',
      });
      expect(parseProgressLine(`::dialog 3 ${json}`)).toEqual({
        kind: 'dialog',
        id: 3,
        dialogType: 'prompt',
        message: 'Name?',
        defaultValue: 'Ana',
      });
    });

    it.each([
      '::dialog x {}',
      '::dialog 1 not-json',
      '::dialog 1 {"dialogType":"toast","message":"m","defaultValue":""}',
      '::dialog 1 {"dialogType":"alert","message":3,"defaultValue":""}',
    ])('treats %s as noise', (line) => {
      expect(parseProgressLine(line)).toEqual({ kind: 'log', text: line });
    });
  });
});
