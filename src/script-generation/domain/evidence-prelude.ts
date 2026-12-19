// The part of the runtime that keeps a screenshot and the HTML of every open
// page when a replay fails. Plain JavaScript inside a string, like the rest of
// the prelude: no backticks and no dollar-brace.
//
// Only DevTools protocol calls that run no script in the page: a screenshot of
// the viewport and the serialized document from the DOM domain. It never uses
// the Runtime or Console domains and never touches the page, so the page, its
// observers and its scripts see nothing.
export const evidencePrelude = String.raw`const EVIDENCE_CALL_TIMEOUT_MS = 3000;
const MAX_EVIDENCE_TABS = 8;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const BASE64 = 'base64';

// The folder the parent made for this run: absolute, existing, a real
// directory and not a link. Anything else, or none, means "write nothing".
function usableRunDirectory(value) {
  if (!value || !path.isAbsolute(value)) return null;
  try {
    return lstatSync(value).isDirectory() ? value : null;
  } catch {
    return null;
  }
}

function createEvidence(context, settings) {
  const { tabs, print } = settings;
  const directory = usableRunDirectory(settings.runDir);
  const timeoutMs = settings.timeoutMs ?? EVIDENCE_CALL_TIMEOUT_MS;

  const ask = (session, method, params) =>
    withTimeout(session.send(method, params), timeoutMs, 'No answer to ' + method);

  async function readScreenshot(session) {
    try {
      const { data } = await ask(session, 'Page.captureScreenshot', { format: 'png' });
      return Buffer.from(data, BASE64);
    } catch {
      return null;
    }
  }

  async function readHtml(session) {
    try {
      const { root } = await ask(session, 'DOM.getDocument', { depth: 0 });
      const { outerHTML } = await ask(session, 'DOM.getOuterHTML', { nodeId: root.nodeId });
      return Buffer.from(outerHTML, 'utf8');
    } catch {
      return null;
    }
  }

  // wx: a name that already exists is left alone.
  function store(name, data) {
    if (data === null) return null;
    try {
      writeFileSync(path.join(directory, name), data, { flag: 'wx' });
      return name;
    } catch {
      return null;
    }
  }

  async function captureTab({ tab, page }) {
    if (page.isClosed?.()) return null;
    let session;
    try {
      session = await context.newCDPSession(page);
    } catch {
      return null;
    }
    try {
      const screenshot = await readScreenshot(session);
      const html = await readHtml(session);
      const isHtmlTruncated = html !== null && html.length > MAX_HTML_BYTES;
      return {
        tab,
        screenshot: store('page-' + tab + '.png', screenshot),
        html: store('page-' + tab + '.html', html && html.subarray(0, MAX_HTML_BYTES)),
        isHtmlTruncated,
      };
    } finally {
      await withTimeout(session.detach(), timeoutMs, 'No answer to detach').catch(() => {});
    }
  }

  return {
    // Best effort per tab; the caller never sees a failure.
    async capture() {
      if (directory === null) return;
      const entries = tabs.list().slice(0, MAX_EVIDENCE_TABS);
      const results = await Promise.all(entries.map(captureTab));
      for (const result of results) {
        if (result && (result.screenshot !== null || result.html !== null)) {
          print('::evidence ' + JSON.stringify(result));
        }
      }
    },
  };
}
`;
