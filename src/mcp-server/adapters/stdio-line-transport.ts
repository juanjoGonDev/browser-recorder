import { on } from 'node:events';
import type { Readable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

import type { LineTransport } from '../application/ports/line-transport.ts';
import { MAX_LINE_LENGTH } from '../domain/mcp-protocol.ts';

export interface WritableLines {
  write(text: string, callback?: (error?: Error | null) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
}

const NEWLINE = '\n';
const CARRIAGE_RETURN = '\r';

function withoutCarriageReturn(line: string): string {
  return line.endsWith(CARRIAGE_RETURN) ? line.slice(0, -1) : line;
}

/**
 * Splits chunks into lines while holding at most one line in memory. A line
 * past the limit is passed on cut to one character over it, so the protocol
 * refuses it, and the rest of it is skipped up to its newline.
 */
class LineSplitter {
  private readonly maxLength: number;
  private pending = '';
  private isSkipping = false;

  constructor(maxLength: number) {
    this.maxLength = maxLength;
  }

  push(text: string): string[] {
    const parts = text.split(NEWLINE);
    const tail = parts.pop() ?? '';
    const lines: string[] = [];
    for (const part of parts) {
      const line = this.isSkipping ? null : this.pending + part;
      this.pending = '';
      this.isSkipping = false;
      if (line !== null) lines.push(this.bounded(withoutCarriageReturn(line)));
    }
    if (!this.isSkipping) this.hold(tail, lines);
    return lines;
  }

  /** What is left when the input ends without a final newline. */
  flush(): string[] {
    const rest = this.isSkipping ? '' : this.pending;
    this.pending = '';
    return rest === '' ? [] : [this.bounded(withoutCarriageReturn(rest))];
  }

  private hold(tail: string, lines: string[]): void {
    this.pending += tail;
    if (this.pending.length <= this.maxLength) return;
    lines.push(this.bounded(this.pending));
    this.pending = '';
    this.isSkipping = true;
  }

  private bounded(line: string): string {
    return line.slice(0, this.maxLength + 1);
  }
}

async function* readLines(
  input: Readable,
  maxLength: number,
  signal: AbortSignal,
): AsyncGenerator<string> {
  const decoder = new StringDecoder('utf8');
  const splitter = new LineSplitter(maxLength);
  try {
    for await (const [chunk] of on(input, 'data', { signal, close: ['end'] })) {
      const text =
        typeof chunk === 'string' ? chunk : decoder.write(chunk as Buffer);
      yield* splitter.push(text);
    }
  } catch {
    // Closed, or the input failed: either way there is nothing more to read.
    return;
  }
  yield* splitter.push(decoder.end());
  yield* splitter.flush();
}

/**
 * Newline-delimited messages over the process streams. stdout carries only
 * protocol lines: nothing else in the process may write to it.
 */
export function createStdioLineTransport(
  input: Readable,
  output: WritableLines,
  maxLineLength = MAX_LINE_LENGTH,
): LineTransport {
  const stop = new AbortController();
  // A client that went away is not an error of the server.
  output.on('error', () => undefined);
  return {
    lines: () => readLines(input, maxLineLength, stop.signal),
    send: (line) =>
      new Promise((resolve) => {
        try {
          output.write(`${line}\n`, () => {
            resolve();
          });
        } catch {
          resolve();
        }
      }),
    close: () => {
      stop.abort();
    },
  };
}
