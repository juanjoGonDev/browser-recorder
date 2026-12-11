/**
 * The inspector child's program, as CommonJS text for `node -e`. It lives in a
 * string so `tsc` ships it inside `dist/` with no build change. It reads
 * `{pfx, passphrase}` from stdin, opens the container with the documented
 * route (a server-side TLSSocket over the secure context, no handshake) and
 * prints one JSON line.
 */
export const INSPECTOR_SOURCE = `
const tls = require('node:tls');
const net = require('node:net');
const { X509Certificate } = require('node:crypto');

function classify(error) {
  const text = String((error && error.message) || '');
  if (/mac verify failure/i.test(text)) return 'wrong-password';
  if (error && error.code === 'ERR_CRYPTO_UNSUPPORTED_OPERATION') {
    return 'unsupported';
  }
  return 'not-a-certificate';
}

function readLeaf(pfx, passphrase) {
  const secureContext = tls.createSecureContext({ pfx, passphrase });
  const socket = new tls.TLSSocket(new net.Socket(), {
    isServer: true,
    secureContext,
  });
  const raw = socket.getCertificate();
  socket.destroy();
  if (!raw || !raw.raw) throw new Error('no leaf certificate');
  return new X509Certificate(raw.raw);
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { input += chunk; });
process.stdin.on('end', () => {
  let result;
  try {
    const request = JSON.parse(input);
    const leaf = readLeaf(Buffer.from(request.pfx, 'base64'), request.passphrase);
    result = {
      kind: 'ok',
      subject: leaf.subject,
      issuer: leaf.issuer,
      validFrom: leaf.validFromDate.toISOString(),
      validTo: leaf.validToDate.toISOString(),
      fingerprint256: leaf.fingerprint256,
    };
  } catch (error) {
    result = { kind: classify(error) };
  }
  process.stdout.write(JSON.stringify(result) + '\\n');
});
`;
