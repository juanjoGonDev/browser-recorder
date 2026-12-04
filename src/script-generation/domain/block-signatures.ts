import { jsString, jsStringArray } from './js-literal.ts';

export interface BlockSignature {
  readonly vendor: string;
  /** Every marker must appear (any letter case) for the page to match. */
  readonly markers: readonly string[];
  /** A regular expression source whose group 1 is the support ID. */
  readonly idPattern: string;
}

/**
 * One row per vendor: adding a vendor is adding a row, never editing the
 * matcher. The ID patterns accept a fixed character set only, so page text
 * cannot reach a marker through them. A row must match block or challenge
 * pages and not ordinary content, which is why Cloudflare needs more than its
 * Ray ID (origin errors carry one too).
 */
export const BLOCK_SIGNATURES: readonly BlockSignature[] = [
  {
    vendor: 'F5',
    markers: ['The requested URL was rejected', 'support ID'],
    idPattern: String.raw`support id is:?\s*(\d{1,64})`,
  },
  {
    vendor: 'Cloudflare',
    markers: ['Sorry, you have been blocked', 'Ray ID'],
    idPattern: String.raw`ray id:?(?:\s|<[^>]{0,120}>)*([0-9a-f]{16})`,
  },
  {
    vendor: 'Akamai',
    markers: ['Access Denied', 'Reference #'],
    idPattern: String.raw`reference #\s*((?:[0-9a-f]{1,16}\.){1,6}[0-9a-f]{1,16})`,
  },
  {
    vendor: 'Imperva',
    markers: ['Incapsula incident ID'],
    idPattern: String.raw`incapsula incident id:?\s*(\d{1,30}(?:-\d{1,30}){0,3})`,
  },
];

function renderRow(row: BlockSignature): string {
  return `{ vendor: ${jsString(row.vendor)}, markers: ${jsStringArray(row.markers)}, idPattern: ${jsString(row.idPattern)} }`;
}

/** The table as a JavaScript constant for the generated script. */
export function renderBlockSignatures(): string {
  return `const BLOCK_SIGNATURES = [\n${BLOCK_SIGNATURES.map((row) => `  ${renderRow(row)},`).join('\n')}\n];\n`;
}
