// The client-certificate part of the runtime, emitted only for a recording
// that has an assignment. Plain JavaScript inside a string, like the rest of
// the prelude: no backticks and no dollar-brace. It needs `tls` imported by
// the script. The certificate arrives on the first stdin line and nowhere
// else: never from argv, env or a file.
export const certificatePrelude = String.raw`const HANDOFF_TIMEOUT_MS = 10000;
const HANDOFF_MAX_BYTES = 2 * 1024 * 1024;
const HANDOFF_VERSION = 1;
const MAX_HANDOFF_ORIGINS = 32;
const NEWLINE_BYTE = 10;
const HANDOFF_FAILURE = 'browser-recorder did not hand over the client certificate.';

// The message never carries any part of the payload. Exits once the line is
// flushed; the returned promise never settles so the caller stops here.
function failHandoff(message) {
  process.stdout.write('::error - ' + JSON.stringify(message) + '\n', () => process.exit(1));
  return new Promise(() => {});
}

// Reads exactly one line and puts any later bytes back on the stream, so the
// abort reader still sees them. Resolves null on a missing line.
function readHandoffLine(input, timeoutMs, maxBytes) {
  return new Promise((resolve) => {
    let received = Buffer.alloc(0);
    const finish = (line) => {
      clearTimeout(timer);
      input.off('readable', onReadable);
      input.off('end', onEnd);
      resolve(line);
    };
    const onEnd = () => finish(null);
    const onReadable = () => {
      let chunk;
      while ((chunk = input.read()) !== null) {
        received = Buffer.concat([received, chunk]);
        const newline = received.indexOf(NEWLINE_BYTE);
        if (newline >= 0) {
          const rest = received.subarray(newline + 1);
          if (rest.length > 0) input.unshift(rest);
          return finish(received.subarray(0, newline).toString('utf8'));
        }
        if (received.length > maxBytes) return finish(null);
      }
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    input.on('readable', onReadable);
    input.on('end', onEnd);
  });
}

function isHttpsOrigin(value) {
  return typeof value === 'string' && URL.canParse(value)
    && new URL(value).protocol === 'https:' && new URL(value).origin === value;
}

function hasTextFields({ label, pfx, passphrase }) {
  return [label, pfx, passphrase].every((field) => typeof field === 'string') && pfx.length > 0;
}

function hasOrigins(origins) {
  return Array.isArray(origins) && origins.length >= 1 && origins.length <= MAX_HANDOFF_ORIGINS && origins.every(isHttpsOrigin);
}

function hasPems(pems) {
  return Array.isArray(pems) && pems.every((pem) => typeof pem === 'string');
}

function parseHandoff(line) {
  let parsed;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }
  const certificate = parsed?.certificate;
  if (parsed?.version !== HANDOFF_VERSION || typeof certificate !== 'object' || certificate === null) return null;
  const { label, pfx, passphrase, origins, extraCaCertificates } = certificate;
  const isValid = hasTextFields(certificate) && hasOrigins(origins) && hasPems(extraCaCertificates);
  return isValid ? { label, pfx, passphrase, origins, extraCaCertificates } : null;
}

// The vault already checked the password, so a load failure means this Node.js
// cannot read the file's encryption (the legacy provider is not available).
function legacyProviderMessage(label) {
  return 'The certificate "' + label + '" needs the OpenSSL legacy provider, which this Node.js lacks. Re-export it with AES-256.';
}

// Node never sets OpenSSL's partial-chain flag, so an added intermediate is not
// a trust anchor: verification still has to reach a self-signed root. The list
// is default + system + the intermediates browser-recorder fetched. Every
// failure is silent and leaves the list as it was (older Node, bad PEM).
function trustServerChains(extra) {
  try {
    const base = tls.getCACertificates('default');
    let system = [];
    try { system = tls.getCACertificates('system'); } catch {}
    tls.setDefaultCACertificates([...new Set([...base, ...system, ...extra])]);
  } catch {}
}

// One Patchright client certificate entry per handed-over origin.
async function readClientCertificates(input = process.stdin, options = {}) {
  const line = await readHandoffLine(input, options.timeoutMs ?? HANDOFF_TIMEOUT_MS, options.maxBytes ?? HANDOFF_MAX_BYTES);
  const handoff = line === null ? null : parseHandoff(line);
  if (handoff === null) return failHandoff(HANDOFF_FAILURE);
  const pfx = Buffer.from(handoff.pfx, 'base64');
  try {
    tls.createSecureContext({ pfx, passphrase: handoff.passphrase });
  } catch {
    return failHandoff(legacyProviderMessage(handoff.label));
  }
  trustServerChains(handoff.extraCaCertificates);
  return handoff.origins.map((origin) => ({ origin, pfx, passphrase: handoff.passphrase }));
}

// Adds the entries to every launch, so the launch prelude stays unchanged.
function withClientCertificates(chromium, certificates) {
  return {
    launchPersistentContext: (userDataDir, options) =>
      chromium.launchPersistentContext(userDataDir, { ...options, clientCertificates: certificates }),
  };
}
`;
