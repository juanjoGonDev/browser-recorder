/** The one `vault.json`, as text. */
export interface VaultFile {
  /** `null` means there is no vault file. */
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
  remove(): Promise<void>;
}
