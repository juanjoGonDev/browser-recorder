import { homedir } from 'node:os';

import type { VaultFailureDetail } from '../certificate-vault/domain/vault-errors.ts';

/** What a message may name; every field is optional text the caller trusts. */
export interface MessageContext {
  readonly platform: string;
  readonly vaultFolder: string;
  /** Shown as `~` in vault messages; defaults to the current user's home. */
  readonly homeFolder?: string;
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

/**
 * Kept in step with `legacyProviderMessage` in the script prelude, which the
 * generated script prints for the same failure; a test compares the two.
 */
export function legacyProviderMessage(label: string): string {
  return `The certificate "${label}" needs the OpenSSL legacy provider, which this Node.js lacks. Re-export it with AES-256.`;
}

/**
 * An unbroken label cannot wrap, so one of 60 characters overflows a 40-column
 * frame; the shared message keeps its template and only the label is cut.
 */
const MAX_SHOWN_LABEL = 28;

function shortLabel(label: string): string {
  const characters = Array.from(label);
  if (characters.length <= MAX_SHOWN_LABEL) return label;
  return `${characters.slice(0, MAX_SHOWN_LABEL - 1).join('')}…`;
}

/** The relaunch notice already says why and what to do, so it stands alone. */
function legacyProvider(
  _failure: VaultFailureDetail,
  context: MessageContext,
): string {
  return (
    context.relaunchNotice ??
    legacyProviderMessage(shortLabel(labelOf(context)))
  );
}

const isWindows = (platform: string): boolean => platform === 'win32';

/** Windows paths ignore letter case; the others do not. */
function startsWithFolder(path: string, folder: string, platform: string) {
  if (!isWindows(platform)) return path.startsWith(folder);
  return path.toLowerCase().startsWith(folder.toLowerCase());
}

/** A path with the home folder shortened, so the width stays bounded. */
function shortenHome(path: string, context: MessageContext): string {
  const home = context.homeFolder ?? homedir();
  const rest = path.slice(home.length);
  const isUnderHome =
    home.length > 0 &&
    startsWithFolder(path, home, context.platform) &&
    (rest.startsWith('/') || rest.startsWith('\\'));
  return isUnderHome ? `~${rest}` : path;
}

const folderOf = (context: MessageContext): string =>
  shortenHome(context.vaultFolder, context);

/** The typed path as the two file failures print it: last, and shortened. */
const typedPathOf = (context: MessageContext): string =>
  context.typedPath === undefined
    ? pathOf(context)
    : shortenHome(context.typedPath, context);

const RECOVERY = 'and import the certificates again.';

const DESCRIBERS: Readonly<Record<VaultFailureDetail['kind'], Describe>> = {
  'wrong-password': () => 'The password does not open this certificate.',
  'not-a-certificate': () =>
    'This file is not a .p12/.pfx certificate with its private key.',
  unsupported: () =>
    'This certificate uses an encryption this Node.js cannot read.',
  'file-missing': (_failure, context) => `No file at ${typedPathOf(context)}.`,
  'file-denied': (_failure, context) =>
    `Permission denied reading ${typedPathOf(context)}.`,
  'file-too-large': () =>
    'The file is larger than 1 MiB; a .p12/.pfx certificate is much smaller.',
  duplicate: (failure) =>
    `This certificate is already in the vault as "${failure.kind === 'duplicate' ? failure.label : ''}".`,
  'invalid-label': invalidLabel,
  'keystore-unavailable': keystoreUnavailable,
  'key-missing': (_failure, context) =>
    `The vault key is gone from the ${keystoreName(context.platform)}. Delete ${folderOf(context)} ${RECOVERY}`,
  'vault-unreadable': (_failure, context) =>
    `The certificate vault cannot be decrypted. Delete ${folderOf(context)} ${RECOVERY}`,
  'certificate-missing': (_failure, context) =>
    `The certificate assigned to "${context.recording ?? 'this recording'}" is no longer in the vault. Assign one with c in the library.`,
  'certificate-expired': (_failure, context) =>
    `The certificate "${labelOf(context)}" expired on ${context.expiredOn ?? 'an earlier date'}. Import the renewed one and assign it with c in the library.`,
  'legacy-provider-unavailable': legacyProvider,
  'debug-logging-enabled': () =>
    'Recording with a certificate is refused while DEBUG is set: debug logs would print its password. Unset DEBUG and start browser-recorder again.',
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
