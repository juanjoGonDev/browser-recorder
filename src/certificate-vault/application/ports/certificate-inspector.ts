import type { InspectionResult } from '../../domain/inspection-result.ts';

/** Reads a `.p12`/`.pfx` in an isolated child: secrets travel on stdin only. */
export interface CertificateInspector {
  inspect(pfxBase64: string, passphrase: string): Promise<InspectionResult>;
}
