/**
 * Reads the file the user pointed at as base64 (at most 1 MiB). Failures are
 * thrown as `VaultFailure`: `file-missing`, `file-denied` or `file-too-large`.
 */
export interface CertificateFileReader {
  read(path: string): Promise<string>;
}
