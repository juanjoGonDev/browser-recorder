import type { ResultRecord } from '../../shared/domain/result-record.ts';
import { readResultRecord } from '../../shared/domain/read-result-record.ts';

export interface NavigationMarker {
  readonly kind: 'navigation';
  readonly step: number | null;
  readonly tab: number;
  readonly status: number;
  readonly method: string;
  readonly url: string;
  readonly atMs: number;
}

export interface RequestMarker {
  readonly kind: 'request';
  readonly step: number | null;
  readonly tab: number;
  /** `null` when the request failed before any response. */
  readonly status: number | null;
  readonly failure: string | null;
  readonly resourceType: string;
  readonly method: string;
  readonly url: string;
  readonly atMs: number;
}

export type BlockReason = 'status' | 'signature';

export interface BlockMarker {
  readonly kind: 'block';
  readonly step: number | null;
  readonly tab: number;
  readonly reason: BlockReason;
  readonly status: number;
  readonly vendor: string | null;
  readonly supportId: string | null;
  readonly url: string;
}

export interface EvidenceMarker {
  readonly kind: 'evidence';
  readonly tab: number;
  readonly screenshot: string | null;
  readonly html: string | null;
  readonly isHtmlTruncated: boolean;
}

export interface ResultMarker {
  readonly kind: 'result';
  readonly result: ResultRecord;
}

export type RunMarker =
  | NavigationMarker
  | RequestMarker
  | BlockMarker
  | EvidenceMarker
  | ResultMarker;

const MARKER_LINE = /^::(nav|request|block|evidence|result) (\{.*\})$/u;
const MAX_RESULT_LINE_LENGTH = 20_000;
const MAX_URL_LENGTH = 2048;
const MIN_STATUS = 100;
const MAX_STATUS = 599;
const MAX_TAB = 999;
const METHOD_FORMAT = /^[A-Z]{1,16}$/u;
const RESOURCE_TYPE_FORMAT = /^[a-z]{1,20}$/u;
const FAILURE_FORMAT = /^[A-Za-z0-9_:. -]{1,64}$/u;
const VENDOR_FORMAT = /^[A-Za-z0-9 ]{1,32}$/u;
const SUPPORT_ID_FORMAT = /^[0-9A-Za-z.-]{1,64}$/u;
const SCREENSHOT_FORMAT = /^page-\d{1,3}\.png$/u;
const HTML_FORMAT = /^page-\d{1,3}\.html$/u;

type Raw = Readonly<Record<string, unknown>>;

function isIntegerIn(
  value: unknown,
  min: number,
  max: number,
): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

const isElapsed = (value: unknown): value is number =>
  isIntegerIn(value, 0, Number.MAX_SAFE_INTEGER);
const isTab = (value: unknown): value is number =>
  isIntegerIn(value, 1, MAX_TAB);
const isStatus = (value: unknown): value is number =>
  isIntegerIn(value, MIN_STATUS, MAX_STATUS);
const isStep = (value: unknown): value is number | null =>
  value === null || isElapsed(value);

function matches(value: unknown, format: RegExp): value is string {
  return typeof value === 'string' && format.test(value);
}

function isNullOr(value: unknown, format: RegExp): value is string | null {
  return value === null || matches(value, format);
}

function isUrlText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_URL_LENGTH;
}

function decodeNavigation(raw: Raw): NavigationMarker | null {
  const { step, tab, status, method, url, ms } = raw;
  if (!isStep(step) || !isTab(tab) || !isStatus(status)) return null;
  if (!matches(method, METHOD_FORMAT) || !isUrlText(url) || !isElapsed(ms)) {
    return null;
  }
  return {
    kind: 'navigation',
    step,
    tab,
    status,
    method,
    url,
    atMs: ms,
  };
}

function decodeRequest(raw: Raw): RequestMarker | null {
  const { step, tab, status, failure, type, method, url, ms } = raw;
  if (!isStep(step) || !isTab(tab)) return null;
  if (status !== null && !isStatus(status)) return null;
  if (!isNullOr(failure, FAILURE_FORMAT)) return null;
  if (!matches(type, RESOURCE_TYPE_FORMAT)) return null;
  if (!matches(method, METHOD_FORMAT) || !isUrlText(url) || !isElapsed(ms)) {
    return null;
  }
  return {
    kind: 'request',
    step,
    tab,
    status,
    failure,
    resourceType: type,
    method,
    url,
    atMs: ms,
  };
}

function decodeBlock(raw: Raw): BlockMarker | null {
  const { step, tab, reason, status, vendor, supportId, url } = raw;
  if (!isStep(step) || !isTab(tab) || !isStatus(status)) return null;
  if (reason !== 'status' && reason !== 'signature') return null;
  if (!isNullOr(vendor, VENDOR_FORMAT)) return null;
  if (!isNullOr(supportId, SUPPORT_ID_FORMAT) || !isUrlText(url)) return null;
  return {
    kind: 'block',
    step,
    tab,
    reason,
    status,
    vendor,
    supportId,
    url,
  };
}

function decodeEvidence(raw: Raw): EvidenceMarker | null {
  const { tab, screenshot, html, isHtmlTruncated } = raw;
  if (!isTab(tab) || typeof isHtmlTruncated !== 'boolean') return null;
  if (!isNullOr(screenshot, SCREENSHOT_FORMAT)) return null;
  if (!isNullOr(html, HTML_FORMAT)) return null;
  return { kind: 'evidence', tab, screenshot, html, isHtmlTruncated };
}

function decodeResult(raw: Raw): ResultMarker | null {
  const result = readResultRecord(raw);
  return result === null ? null : { kind: 'result', result };
}

const DECODERS: Readonly<Record<string, (raw: Raw) => RunMarker | null>> = {
  nav: decodeNavigation,
  request: decodeRequest,
  block: decodeBlock,
  evidence: decodeEvidence,
  result: decodeResult,
};

function parsePayload(text: string): Raw | null {
  try {
    const value: unknown = JSON.parse(text);
    const isObject =
      typeof value === 'object' && value !== null && !Array.isArray(value);
    return isObject ? (value as Raw) : null;
  } catch {
    return null;
  }
}

/**
 * Reads a `::nav`, `::request`, `::block` or `::evidence` line. Every field is
 * validated, because a page controls some of the text a script prints;
 * anything invalid is `null` and the caller keeps the line as plain output. A
 * URL is kept as it came: the run log reduces it from that original text,
 * after it has looked for typed values in it, since a reduction made here
 * could cut a typed value and leave the rest of it in the log.
 */
export function decodeRunMarker(line: string): RunMarker | null {
  if (line.length > MAX_RESULT_LINE_LENGTH && line.startsWith('::result ')) {
    return null;
  }
  const match = MARKER_LINE.exec(line);
  const decode = match?.[1] === undefined ? undefined : DECODERS[match[1]];
  const payload = match?.[2] === undefined ? null : parsePayload(match[2]);
  if (decode === undefined || payload === null) return null;
  return decode(payload);
}
