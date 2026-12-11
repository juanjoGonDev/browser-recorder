import { createReadStream } from 'node:fs';
import type { Readable } from 'node:stream';

import { MAX_INPUTS_JSON_BYTES } from '../../shared/domain/recording-inputs.ts';
import type { InputFileContent } from '../application/ports/replay-command-services.ts';

const STDIN_PATH = '-';
const ERROR_CODE = /^[A-Z0-9_]{1,24}$/u;
const TOO_LARGE = `The inputs file must hold at most ${String(MAX_INPUTS_JSON_BYTES / 1024)} KiB.`;
const BYTE_ORDER_MARK = /^\uFEFF/u;
const NOT_AN_OBJECT = 'The inputs file must hold one JSON object.';

function invalid(message: string): InputFileContent {
  return { kind: 'invalid', message };
}

/** The bytes of a stream, or `null` once it goes past the cap. */
async function readBounded(stream: Readable): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > MAX_INPUTS_JSON_BYTES) {
      stream.destroy();
      return null;
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function parseObject(text: string): InputFileContent {
  let value: unknown;
  try {
    value = JSON.parse(text.replace(BYTE_ORDER_MARK, ''));
  } catch {
    return invalid(NOT_AN_OBJECT);
  }
  const isObject =
    typeof value === 'object' && value !== null && !Array.isArray(value);
  return isObject
    ? { kind: 'read', values: value as Record<string, unknown> }
    : invalid(NOT_AN_OBJECT);
}

// Only the error code is shown: the file may hold a secret, and so may a
// message that quotes it.
function unreadable(error: unknown): InputFileContent {
  const code = (error as { code?: unknown } | null)?.code;
  const reason =
    typeof code === 'string' && ERROR_CODE.test(code) ? ` (${code})` : '';
  return invalid(`The inputs file could not be read${reason}.`);
}

/**
 * Reads `--input-file`: a path, or `-` for standard input, at most 16 KiB of
 * one JSON object. Never throws: every problem is a message safe to print.
 */
export function createInputFileReader(
  stdin: Readable,
): (path: string) => Promise<InputFileContent> {
  return async (path) => {
    try {
      const stream = path === STDIN_PATH ? stdin : createReadStream(path);
      const bytes = await readBounded(stream);
      return bytes === null
        ? invalid(TOO_LARGE)
        : parseObject(bytes.toString('utf8'));
    } catch (error) {
      return unreadable(error);
    }
  };
}
