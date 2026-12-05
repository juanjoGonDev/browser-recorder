import { describe, expect, it } from 'vitest';
import { X509Certificate } from 'node:crypto';
import { createNodeCertificateInspector } from '../../../src/server-trust/adapters/node-x509-certificate-inspector.ts';
import { certificateFixture } from '../../support/mtls-server.ts';

const inspector = createNodeCertificateInspector();

function inspect(file: string) {
  const inspected = inspector.inspect(certificateFixture(file));
  if (inspected === null) throw new Error(`${file} did not parse`);
  return inspected;
}

describe('src/server-trust/adapters/node-x509-certificate-inspector.ts', () => {
  it('reads the CA flag: the intermediate is a CA and the leaf is not', () => {
    expect(inspect('aia-intermediate.cer').facts.isCa).toBe(true);
    expect(inspect('aia-leaf.cer').facts.isCa).toBe(false);
    expect(inspect('aia-root.pem').facts.isCa).toBe(true);
  });

  it('reads the AIA extension of the leaf', () => {
    expect(inspect('aia-leaf.cer').facts.infoAccess).toContain(
      'http://127.0.0.1:29391/intermediate.cer',
    );
    expect(inspect('aia-intermediate.cer').facts.infoAccess).toBeUndefined();
  });

  it('reads the validity window and a PEM form of the certificate', () => {
    const { facts } = inspect('aia-leaf.cer');
    expect(facts.validTo.getFullYear()).toBe(2126);
    expect(facts.validFrom.getTime()).toBeLessThan(Date.now());
    expect(facts.pem).toMatch(/^-----BEGIN CERTIFICATE-----\n/u);
    expect(facts.fingerprint256).toMatch(/^[0-9A-F]{2}(?::[0-9A-F]{2}){31}$/u);
  });

  it('says the intermediate issued the leaf, and not the other way round', () => {
    const leaf = inspect('aia-leaf.cer');
    const intermediate = inspect('aia-intermediate.cer');
    expect(intermediate.isIssuerOf(leaf)).toBe(true);
    expect(leaf.isIssuerOf(intermediate)).toBe(false);
  });

  it('refuses the impostor: the same name with another key does not verify', () => {
    const leaf = inspect('aia-leaf.cer');
    const impostor = inspect('aia-impostor.cer');
    expect(impostor.facts.isCa).toBe(true);
    expect(impostor.isIssuerOf(leaf)).toBe(false);
  });

  it('refuses an impostor with the same name and the same key identifier: only the signature tells', () => {
    const leaf = inspect('aia-forged-leaf.cer');
    const intermediate = inspect('aia-forged-intermediate.cer');
    const impostor = inspect('aia-forged-impostor.cer');
    // The precondition: the name and key identifier checks cannot tell them apart.
    const raw = (file: string) => new X509Certificate(certificateFixture(file));
    expect(
      raw('aia-forged-leaf.cer').checkIssued(raw('aia-forged-impostor.cer')),
    ).toBe(true);
    expect(inspect('aia-forged-root.pem').isIssuerOf(impostor)).toBe(true);
    expect(intermediate.isIssuerOf(leaf)).toBe(true);
    expect(impostor.isIssuerOf(leaf)).toBe(false);
  });

  it('says the root issued the intermediate', () => {
    expect(
      inspect('aia-root.pem').isIssuerOf(inspect('aia-intermediate.cer')),
    ).toBe(true);
  });

  it('parses the same certificate from DER and from PEM', () => {
    const fromDer = inspect('aia-intermediate.cer');
    const fromPem = inspector.inspect(fromDer.facts.pem);
    expect(fromPem?.facts.fingerprint256).toBe(fromDer.facts.fingerprint256);
  });

  it('gives null for a body that holds more than exactly one certificate', () => {
    const der = certificateFixture('aia-intermediate.cer');
    const other = certificateFixture('aia-impostor.cer');
    const pem = inspect('aia-root.pem').facts.pem;

    expect(
      inspector.inspect(Buffer.concat([der, Buffer.from('trailing bytes')])),
    ).toBeNull();
    expect(inspector.inspect(Buffer.concat([der, other]))).toBeNull();
    expect(inspector.inspect(`${pem}${pem}`)).toBeNull();
    expect(inspector.inspect(`${pem}trailing text`)).toBeNull();
  });

  it('reads one PEM certificate given as text or as bytes, with whitespace around it', () => {
    const { facts } = inspect('aia-root.pem');
    const padded = `\n${facts.pem}\n\n`;

    expect(inspector.inspect(padded)?.facts.fingerprint256).toBe(
      facts.fingerprint256,
    );
    expect(inspector.inspect(Buffer.from(padded))?.facts.fingerprint256).toBe(
      facts.fingerprint256,
    );
  });

  describe('a PEM certificate with text outside its block', () => {
    const { facts } = inspect('aia-root.pem');
    const bagAttributes =
      'Bag Attributes\n    friendlyName: root\nsubject=/CN=Root\nissuer=/CN=Root\n';
    const utf8Bom = Buffer.from([0xef, 0xbb, 0xbf]);

    it.each([
      ['explanatory text before it', `Certificate of the root:\n${facts.pem}`],
      ['OpenSSL bag attributes before it', `${bagAttributes}${facts.pem}`],
      ['a UTF-8 BOM before it as text', `\uFEFF${facts.pem}`],
    ])('reads it with %s', (_name, text) => {
      expect(inspector.inspect(text)?.facts.fingerprint256).toBe(
        facts.fingerprint256,
      );
      expect(inspector.inspect(Buffer.from(text))?.facts.fingerprint256).toBe(
        facts.fingerprint256,
      );
    });

    it('reads it behind a UTF-8 BOM given as bytes', () => {
      const bytes = Buffer.concat([utf8Bom, Buffer.from(facts.pem)]);

      expect(inspector.inspect(bytes)?.facts.fingerprint256).toBe(
        facts.fingerprint256,
      );
    });

    it('still requires exactly one certificate and nothing after it', () => {
      const other = inspect('aia-impostor.cer').facts.pem;

      expect(
        inspector.inspect(`${bagAttributes}${facts.pem}${other}`),
      ).toBeNull();
      expect(
        inspector.inspect(`${bagAttributes}${facts.pem}trailing text`),
      ).toBeNull();
      expect(
        inspector.inspect(`${bagAttributes}no certificate here`),
      ).toBeNull();
    });
  });

  it('gives null for garbage, an empty body and a PKCS#7 bundle', () => {
    expect(inspector.inspect(new Uint8Array([1, 2, 3, 4]))).toBeNull();
    expect(inspector.inspect(new Uint8Array())).toBeNull();
    expect(
      inspector.inspect('-----BEGIN PKCS7-----\nAAAA\n-----END PKCS7-----\n'),
    ).toBeNull();
    expect(inspector.inspect(certificateFixture('aia-server.p12'))).toBeNull();
  });
});
