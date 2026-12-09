import { createInterface } from 'node:readline';

import type { LineTransport } from '../application/ports/line-transport.ts';

export interface WritableLines {
  write(text: string, callback?: (error?: Error | null) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
}

/**
 * Newline-delimited messages over the process streams. stdout carries only
 * protocol lines: nothing else in the process may write to it.
 */
export function createStdioLineTransport(
  input: NodeJS.ReadableStream,
  output: WritableLines,
): LineTransport {
  const reader = createInterface({ input, crlfDelay: Infinity });
  // A client that went away is not an error of the server.
  output.on('error', () => undefined);
  return {
    lines: () => reader,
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
      reader.close();
    },
  };
}
