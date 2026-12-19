// The part of the runtime that decides whether a site blocked the replay.
// Plain JavaScript inside a string, like the rest of the prelude: no backticks
// and no dollar-brace. The decision is made in Node from the document response
// and its text body; nothing runs in the page.
import { renderBlockSignatures } from './block-signatures.ts';

const matcher = String.raw`const SUPPORT_ID_FORMAT = /^[0-9A-Za-z.-]{1,64}$/u;
const NUMERIC_ENTITY = /&#(x[0-9a-f]+|[0-9]+);/giu;
const MAX_CODE_POINT = 0x10ffff;
const HEX_RADIX = 16;

// Akamai writes "Reference #" with numeric entities; decode only those.
function decodeNumericEntities(text) {
  return text.replace(NUMERIC_ENTITY, (_, code) => {
    const isHex = code[0] === 'x' || code[0] === 'X';
    const point = isHex ? parseInt(code.slice(1), HEX_RADIX) : parseInt(code, 10);
    return point > 0 && point <= MAX_CODE_POINT ? String.fromCodePoint(point) : '';
  });
}

// An ID that is not entirely inside the safe set is dropped, never trimmed.
function readSupportId(row, text) {
  const match = new RegExp(row.idPattern + '(?![0-9A-Za-z.-])', 'iu').exec(text);
  const id = match ? match[1] : '';
  return SUPPORT_ID_FORMAT.test(id) ? id : null;
}

function findBlockSignature(text) {
  const decoded = decodeNumericEntities(text);
  const lower = decoded.toLowerCase();
  const row = BLOCK_SIGNATURES.find((candidate) =>
    candidate.markers.every((marker) => lower.includes(marker.toLowerCase())),
  );
  return row ? { vendor: row.vendor, supportId: readSupportId(row, decoded) } : null;
}
`;

const detection = String.raw`const BLOCKING_STATUSES = [403, 429];
const REDIRECT_STATUS_MIN = 300;
const REDIRECT_STATUS_MAX = 399;
const BODY_TIMEOUT_MS = 3000;
// A 403 or 429 fails whatever its body says; the body only names the vendor.
const STATUS_BODY_TIMEOUT_MS = 500;
const POPUP_WAIT_MS = 1000;
const MAX_SCANNED_BYTES = 64 * 1024;
const MAX_BODY_LENGTH = 1024 * 1024;
// Only pages a person reads can be a block page; a missing type is scanned.
const SCANNED_TYPES = /^(?:text\/|application\/xhtml\+xml)/iu;

class BlockError extends Error {
  constructor(block) {
    super(describeBlock(block));
    this.name = 'BlockError';
    this.block = block;
  }
}

// The vendor and the ID come from the fixed table, the URL is reduced: no
// page text reaches a message.
function describeBlock(block) {
  const facts = ['HTTP ' + block.status];
  if (block.vendor === null) facts.push('vendor unknown');
  if (block.supportId !== null) facts.push('support ID ' + block.supportId);
  const who = block.vendor === null ? 'Blocked' : 'Blocked by ' + block.vendor;
  return who + ' at ' + block.url + ' (' + facts.join(', ') + ')';
}

// The status rule applies to every body; the body is read only when it can be
// a page a person reads, is not a redirect and is not huge.
function isBodyReadable(response) {
  const status = response.status();
  if (status >= REDIRECT_STATUS_MIN && status <= REDIRECT_STATUS_MAX) return false;
  const headers = response.headers();
  const type = headers['content-type'] ?? '';
  if (type !== '' && !SCANNED_TYPES.test(type)) return false;
  const length = Number(headers['content-length']);
  return !(headers['content-length'] !== undefined && length > MAX_BODY_LENGTH);
}

async function readBodyText(response, timeoutMs) {
  try {
    const body = await withTimeout(response.body(), timeoutMs, 'The page body took too long');
    return body.subarray(0, MAX_SCANNED_BYTES).toString('utf8');
  } catch {
    return '';
  }
}

function decideBlock(response, signature) {
  const status = response.status();
  const isStatusBlock = BLOCKING_STATUSES.includes(status);
  if (!isStatusBlock && signature === null) return null;
  return {
    reason: isStatusBlock ? 'status' : 'signature',
    status,
    vendor: signature === null ? null : signature.vendor,
    supportId: signature === null ? null : signature.supportId,
  };
}

// Watches the main-frame document of every page of the context, popups
// included. A block goes to fail() at once; idle() lets a step wait for the
// checks still reading a body, so no action runs on a block page.
function createBlockDetection(context, settings) {
  const { tabs, print, fail, isFailed, describeStep, elapsed } = settings;
  const bodyTimeoutMs = settings.bodyTimeoutMs ?? BODY_TIMEOUT_MS;
  const statusBodyTimeoutMs = settings.statusBodyTimeoutMs ?? STATUS_BODY_TIMEOUT_MS;
  const popupWaitMs = settings.popupWaitMs ?? POPUP_WAIT_MS;
  const pending = new Set();

  // The tab of a main-frame document request, or null for anything else. A
  // popup's first document is issued before its frame exists: it belongs to
  // the page announced next, if one is.
  function tabOfDocument(request) {
    if (!request.isNavigationRequest()) return null;
    let frame;
    try {
      frame = request.frame();
    } catch {
      return tabs.nextTab(popupWaitMs);
    }
    return frame.parentFrame() === null ? Promise.resolve(tabs.of(frame.page())) : null;
  }

  async function inspect(response, url, tab) {
    const canRead = isBodyReadable(response);
    const isStatusBlock = BLOCKING_STATUSES.includes(response.status());
    if (!canRead && !isStatusBlock) return;
    const timeoutMs = isStatusBlock ? statusBodyTimeoutMs : bodyTimeoutMs;
    const text = canRead ? await readBodyText(response, timeoutMs) : '';
    const block = decideBlock(response, text === '' ? null : findBlockSignature(text));
    if (block === null || isFailed()) return;
    await fail(new BlockError({ tab, ...block, url })).catch(() => {});
  }

  async function check(response, request, owner, step) {
    const tab = await owner;
    if (tab === null) return;
    const url = reduceUrl(response.url());
    print('::nav ' + JSON.stringify({
      step,
      tab,
      status: response.status(),
      method: request.method(),
      url,
      ms: elapsed(),
    }));
    await inspect(response, url, tab);
  }

  function onResponse(response) {
    const request = response.request();
    if (isFailed()) return;
    const owner = tabOfDocument(request);
    if (owner === null) return;
    const done = check(response, request, owner, describeStep())
      .catch(() => {})
      .finally(() => pending.delete(done));
    pending.add(done);
  }

  return {
    start() {
      context.on('response', (response) => {
        try {
          onResponse(response);
        } catch {
          // A response the detector cannot read is not a block.
        }
      });
    },
    async idle() {
      while (pending.size > 0) await Promise.all([...pending]);
    },
  };
}
`;

export const blockPrelude = `${renderBlockSignatures()}\n${matcher}\n${detection}`;
