/** Node's CA lists, as PEM strings. */
export interface TrustStore {
  defaults(): readonly string[];
  system(): readonly string[];
  replaceDefaults(pems: readonly string[]): void;
}
