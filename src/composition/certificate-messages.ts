import type { VaultFailureDetail } from '../certificate-vault/domain/vault-errors.ts';

/** What a message may name; every field is optional text the caller trusts. */
export interface MessageContext {
  readonly platform: string;
  readonly vaultFolder: string;
  /** The path the user typed: only the two file failures may print it. */
  readonly typedPath?: string;
  readonly label?: string;
  readonly recording?: string;
  /** `YYYY-MM-DD` of the expiry date. */
  readonly expiredOn?: string;
  readonly relaunchNotice?: string;
}

type Describe = (
  failure: VaultFailureDetail,
  context: MessageContext,
) => string;

const ONE_DAY = 1;
const NO_LABEL = 'this certificate';

const labelOf = (context: MessageContext): string => context.label ?? NO_LABEL;

const pathOf = (context: MessageContext): string =>
  context.typedPath ?? 'the given path';

function keystoreName(platform: string): string {
  if (platform === 'darwin') return 'macOS keychain';
  if (platform === 'win32') return 'Windows DPAPI key file';
  return 'Secret Service';
}

function keystoreUnavailable(
  failure: VaultFailureDetail,
  context: MessageContext,
): string {
  if (context.platform === 'win32') {
    return 'Windows DPAPI could not protect or unprotect the vault key for this user.';
  }
  if (context.platform !== 'darwin') {
    return 'No Secret Service is available; install libsecret-tools and run a keyring such as GNOME Keyring.';
  }
  const isDenied =
    failure.kind === 'keystore-unavailable' && failure.reason === 'denied';
  return isDenied
    ? 'Access to the macOS keychain was denied; unlock the login keychain and try again.'
    : 'The macOS keychain could not be unlocked; unlock the login keychain and try again.';
}

function invalidLabel(failure: VaultFailureDetail): string {
  if (failure.kind === 'invalid-label' && failure.problem === 'collision') {
    return `A certificate named "${failure.label}" already exists.`;
  }
  return 'Enter a label of 1 to 60 printable characters.';
}

function legacyProvider(
  _failure: VaultFailureDetail,
  context: MessageContext,
): string {
  const text = `The certificate "${labelOf(context)}" uses legacy encryption and this Node.js cannot load the OpenSSL legacy provider. Re-export it with AES-256 or use a Node.js build that includes the legacy provider.`;
  return context.relaunchNotice === undefined
    ? text
    : `${text} ${context.relaunchNotice}`;
}

const RECOVERY = 'and import the certificates again.';

const DESCRIBERS: Readonly<Record<VaultFailureDetail['kind'], Describe>> = {
  'wrong-password': () => 'The password does not open this certificate.',
  'not-a-certificate': () =>
    'This file is not a .p12/.pfx certificate with its private key.',
  unsupported: () =>
    'This certificate uses an encryption this Node.js cannot read.',
  'file-missing': (_failure, context) => `No file at ${pathOf(context)}.`,
  'file-denied': (_failure, context) =>
    `${pathOf(context)} cannot be read: permission denied.`,
  'file-too-large': () =>
    'The file is larger than 1 MiB; a .p12/.pfx certificate is much smaller.',
  duplicate: (failure) =>
    `This certificate is already in the vault as "${failure.kind === 'duplicate' ? failure.label : ''}".`,
  'invalid-label': invalidLabel,
  'keystore-unavailable': keystoreUnavailable,
  'key-missing': (_failure, context) =>
    `The vault key is gone from the ${keystoreName(context.platform)}. Delete ${context.vaultFolder} ${RECOVERY}`,
  'vault-unreadable': (_failure, context) =>
    `The certificate vault cannot be decrypted. Delete ${context.vaultFolder} ${RECOVERY}`,
  'certificate-missing': (_failure, context) =>
    `The certificate assigned to "${context.recording ?? 'this recording'}" is no longer in the vault. Assign one with c in the library.`,
  'certificate-expired': (_failure, context) =>
    `The certificate "${labelOf(context)}" expired on ${context.expiredOn ?? 'an earlier date'}. Import the renewed one and assign it with c in the library.`,
  'legacy-provider-unavailable': legacyProvider,
  'debug-logging-enabled': () =>
    'Recording with a certificate is refused while DEBUG is set, because Patchright debug logs would print the certificate and its password. Unset DEBUG and start browser-recorder again.',
};

/** A secret-free, human-readable text for one typed vault failure. */
export function describeVaultFailure(
  failure: VaultFailureDetail,
  context: MessageContext,
): string {
  return DESCRIBERS[failure.kind](failure, context);
}

export function expiringSoonMessage(label: string, daysLeft: number): string {
  if (daysLeft <= 0) return `The certificate "${label}" expires today.`;
  const unit = daysLeft === ONE_DAY ? 'day' : 'days';
  return `The certificate "${label}" expires in ${String(daysLeft)} ${unit}.`;
}
