export const MAX_CERTIFICATE_FILE_BYTES = 1_048_576;

const BASE64_GROUP_CHARS = 4;
const BYTES_PER_GROUP = 3;

/** Whether the base64 text decodes to at most 1 MiB; no decoding needed. */
export function isWithinFileLimit(base64: string): boolean {
  const padding = /=*$/u.exec(base64)?.[0].length ?? 0;
  const bytes =
    Math.floor(base64.length / BASE64_GROUP_CHARS) * BYTES_PER_GROUP - padding;
  return bytes <= MAX_CERTIFICATE_FILE_BYTES;
}
