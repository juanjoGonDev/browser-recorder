import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';

import { createStdioLineTransport } from '../../../src/mcp-server/adapters/stdio-line-transport.ts';

async function collect(lines: AsyncIterable<string>): Promise<string[]> {
  const read: string[] = [];
  for await (const line of lines) read.push(line);
  return read;
}

describe('src/mcp-server/adapters/stdio-line-transport.ts', () => {
  it('reads each line of the input until it ends, whatever the line ending', async () => {
    const input = new PassThrough();
    const transport = createStdioLineTransport(input, new PassThrough());

    const reading = collect(transport.lines());
    input.write('{"a":1}\r\n{"b"');
    input.end(':2}\n');

    await expect(reading).resolves.toStrictEqual(['{"a":1}', '{"b":2}']);
  });

  it('keeps at most one character past the limit of a line too long, and reads on after it', async () => {
    const input = new PassThrough();
    const transport = createStdioLineTransport(input, new PassThrough(), 8);

    const reading = collect(transport.lines());
    for (let chunk = 0; chunk < 50; chunk += 1) input.write('x'.repeat(5));
    input.write('\n{"ok":1}\n');
    input.write('{"long":"0123456789"}\n');
    input.end('é{}');

    await expect(reading).resolves.toStrictEqual([
      'xxxxxxxxx',
      '{"ok":1}',
      '{"long":"',
      'é{}',
    ]);
  });

  it('decodes a character split across two chunks', async () => {
    const input = new PassThrough();
    const transport = createStdioLineTransport(input, new PassThrough());

    const reading = collect(transport.lines());
    const bytes = Buffer.from('"é"\n');
    input.write(bytes.subarray(0, 2));
    input.end(bytes.subarray(2));

    await expect(reading).resolves.toStrictEqual(['"é"']);
  });

  it('writes each message as one line', async () => {
    const output = new PassThrough();
    const transport = createStdioLineTransport(new PassThrough(), output);

    await transport.send('{"x":1}');
    await transport.send('{"y":2}');

    expect(String(output.read())).toBe('{"x":1}\n{"y":2}\n');
  });

  it('stops reading when closed', async () => {
    const input = new PassThrough();
    const transport = createStdioLineTransport(input, new PassThrough());

    const reading = collect(transport.lines());
    input.write('first\n');
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
    transport.close();

    await expect(reading).resolves.toStrictEqual(['first']);
  });

  it('settles a write to a client that went away', async () => {
    const output = new PassThrough();
    const transport = createStdioLineTransport(new PassThrough(), output);
    output.destroy();

    await expect(transport.send('{}')).resolves.toBeUndefined();
  });
});
