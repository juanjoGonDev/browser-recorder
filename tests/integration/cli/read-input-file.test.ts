import { rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createInputFileReader } from '../../../src/cli/adapters/read-input-file.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const OBJECT_RULE = 'The inputs file must hold one JSON object.';

describe('src/cli/adapters/read-input-file.ts', () => {
  let scratch: string;
  const fileWith = (name: string, text: string): string => {
    const file = path.join(scratch, name);
    writeFileSync(file, text);
    return file;
  };
  const fromFile = createInputFileReader(Readable.from([]));

  beforeAll(() => {
    scratch = createScratchDir('input-file-');
  });

  afterAll(() => {
    rmSync(scratch, { recursive: true, force: true });
  });

  it('reads one JSON object from a file', async () => {
    const file = fileWith('inputs.json', '{"from":"2027-02-01","people":4}');
    expect(await fromFile(file)).toStrictEqual({
      kind: 'read',
      values: { from: '2027-02-01', people: 4 },
    });
  });

  it('ignores the byte order mark Windows PowerShell 5 writes', async () => {
    const file = fileWith('bom.json', '\uFEFF{"pin":"4321"}');
    expect(await fromFile(file)).toStrictEqual({
      kind: 'read',
      values: { pin: '4321' },
    });
    const read = createInputFileReader(Readable.from(['\uFEFF{"pin":"1"}']));
    expect(await read('-')).toStrictEqual({
      kind: 'read',
      values: { pin: '1' },
    });
  });

  it('reads standard input, in chunks, for -', async () => {
    const read = createInputFileReader(Readable.from(['{"pin":', '"4321"}']));
    expect(await read('-')).toStrictEqual({
      kind: 'read',
      values: { pin: '4321' },
    });
  });

  it('refuses anything but one JSON object', async () => {
    for (const text of ['[1]', 'null', '"text"', '{"a":', '']) {
      expect(await fromFile(fileWith('bad.json', text))).toStrictEqual({
        kind: 'invalid',
        message: OBJECT_RULE,
      });
    }
  });

  it('refuses more than 16 KiB, from a file or from stdin', async () => {
    const large = `{"a":"${'x'.repeat(16_384)}"}`;
    const tooLarge = {
      kind: 'invalid',
      message: 'The inputs file must hold at most 16 KiB.',
    };
    expect(await fromFile(fileWith('large.json', large))).toStrictEqual(
      tooLarge,
    );
    const read = createInputFileReader(Readable.from([large]));
    expect(await read('-')).toStrictEqual(tooLarge);
  });

  it('names the reason a file cannot be read, never its content', async () => {
    expect(await fromFile(path.join(scratch, 'missing.json'))).toStrictEqual({
      kind: 'invalid',
      message: 'The inputs file could not be read (ENOENT).',
    });
  });
});
