import { describe, expect, it } from 'vitest';
import {
  IMPORT_FAILURE_KINDS,
  KEYSTORE_REASONS,
  type VaultFailureDetail,
} from '../../../src/certificate-vault/domain/vault-errors.ts';
import {
  describeVaultFailure,
  expiringSoonMessage,
  legacyProviderMessage,
  type MessageContext,
} from '../../../src/composition/certificate-messages.ts';
import { certificatePrelude } from '../../../src/script-generation/domain/certificate-prelude.ts';

const PASSWORD = 'hunter2-known-password';
const KEY = 'S0VZLUJZVEVTLUtOT1dOLUtFWS1CWVRFUw==';
const TYPED_PATH = '/Users/ana/secret-folder/id.p12';
const VAULT_FOLDER = '/data/browser-recorder/certificates';
const context: MessageContext = {
  platform: 'darwin',
  vaultFolder: VAULT_FOLDER,
  typedPath: TYPED_PATH,
  label: 'FNMT personal',
  recording: 'checkout',
  expiredOn: '2026-11-30',
};

const importFailure = (kind: string): VaultFailureDetail => {
  if (kind === 'duplicate') return { kind, label: 'FNMT personal' };
  if (kind === 'invalid-label') {
    return { kind, problem: 'format', label: PASSWORD };
  }
  if (kind === 'keystore-unavailable') return { kind, reason: 'locked' };
  return { kind } as VaultFailureDetail;
};

const importMessages = (): string[] =>
  IMPORT_FAILURE_KINDS.map((kind) =>
    describeVaultFailure(importFailure(kind), context),
  );

describe('src/composition/certificate-messages.ts', () => {
  it('gives eleven distinct import messages', () => {
    const messages = importMessages();

    expect(messages).toHaveLength(11);
    expect(new Set(messages).size).toBe(11);
  });

  it('never prints a password or key, and only file errors name the typed path', () => {
    const named = IMPORT_FAILURE_KINDS.filter((kind) =>
      describeVaultFailure(importFailure(kind), context).includes(TYPED_PATH),
    );

    expect(named).toEqual(['file-missing', 'file-denied']);
    for (const message of importMessages()) {
      expect(message).not.toContain(KEY);
    }
    expect(
      describeVaultFailure({ kind: 'wrong-password' }, context),
    ).not.toContain(PASSWORD);
  });

  it('words the fixed import failures', () => {
    const text = (kind: 'wrong-password' | 'file-too-large'): string =>
      describeVaultFailure({ kind }, context);

    expect(text('wrong-password')).toBe(
      'The password does not open this certificate.',
    );
    expect(text('file-too-large')).toContain('1 MiB');
    expect(describeVaultFailure({ kind: 'file-missing' }, context)).toBe(
      `No file at ${TYPED_PATH}.`,
    );
    expect(describeVaultFailure({ kind: 'file-denied' }, context)).toBe(
      `${TYPED_PATH} cannot be read: permission denied.`,
    );
  });

  it('names the existing label on a duplicate and the clash on a label error', () => {
    expect(
      describeVaultFailure({ kind: 'duplicate', label: 'Copy' }, context),
    ).toBe('This certificate is already in the vault as "Copy".');
    expect(
      describeVaultFailure(
        { kind: 'invalid-label', problem: 'collision', label: 'fnmt' },
        context,
      ),
    ).toBe('A certificate named "fnmt" already exists.');
    expect(
      describeVaultFailure(
        { kind: 'invalid-label', problem: 'format', label: '' },
        context,
      ),
    ).toBe('Enter a label of 1 to 60 printable characters.');
  });

  it('words the keystore failure per platform', () => {
    const failure: VaultFailureDetail = {
      kind: 'keystore-unavailable',
      reason: 'locked',
    };
    const text = (platform: string): string =>
      describeVaultFailure(failure, { ...context, platform });

    expect(text('darwin')).toContain('keychain');
    expect(text('darwin')).toContain('unlock');
    expect(text('win32')).toContain('DPAPI');
    expect(text('linux')).toContain('Secret Service');
    expect(text('freebsd')).toContain('Secret Service');
    expect(
      describeVaultFailure(
        { kind: 'keystore-unavailable', reason: 'denied' },
        context,
      ),
    ).toContain('denied');
  });

  it('words every keystore reason on every platform without leaking', () => {
    for (const platform of ['darwin', 'win32', 'linux']) {
      for (const reason of KEYSTORE_REASONS) {
        const message = describeVaultFailure(
          { kind: 'keystore-unavailable', reason },
          { ...context, platform },
        );

        expect(message.length).toBeGreaterThan(20);
        expect(message).not.toContain(TYPED_PATH);
      }
    }
  });

  it('points key-missing and vault-unreadable at the vault folder', () => {
    const missing = describeVaultFailure({ kind: 'key-missing' }, context);
    const unreadable = describeVaultFailure(
      { kind: 'vault-unreadable' },
      context,
    );

    expect(missing).toContain(VAULT_FOLDER);
    expect(missing).toContain('macOS keychain');
    expect(unreadable).toContain(VAULT_FOLDER);
    expect(unreadable).not.toBe(missing);
  });

  it('words the use-time failures with the recording, label and date', () => {
    const text = (failure: VaultFailureDetail): string =>
      describeVaultFailure(failure, context);

    expect(text({ kind: 'certificate-missing' })).toBe(
      'The certificate assigned to "checkout" is no longer in the vault. Assign one with c in the library.',
    );
    expect(text({ kind: 'certificate-expired' })).toBe(
      'The certificate "FNMT personal" expired on 2026-11-30. Import the renewed one and assign it with c in the library.',
    );
    expect(text({ kind: 'legacy-provider-unavailable' })).toContain(
      'needs the OpenSSL legacy provider',
    );
    expect(text({ kind: 'debug-logging-enabled' })).toContain('DEBUG');
  });

  it('replaces the legacy-provider message with the relaunch notice when given', () => {
    const withNotice = describeVaultFailure(
      { kind: 'legacy-provider-unavailable' },
      { ...context, relaunchNotice: 'The relaunch failed.' },
    );

    expect(withNotice).toBe('The relaunch failed.');
  });

  it('shows the home folder as ~ in the vault messages', () => {
    const home = { ...context, homeFolder: '/Users/ana' };
    const missing = describeVaultFailure(
      { kind: 'key-missing' },
      { ...home, vaultFolder: '/Users/ana/Library/Application Support/x' },
    );
    const outside = describeVaultFailure(
      { kind: 'vault-unreadable' },
      { ...home, vaultFolder: '/Users/anabel/vault' },
    );

    expect(missing).toContain('Delete ~/Library/Application Support/x ');
    expect(outside).toContain('Delete /Users/anabel/vault ');
  });

  it('shortens a Windows home folder with its own separator', () => {
    const message = describeVaultFailure(
      { kind: 'key-missing' },
      {
        ...context,
        platform: 'win32',
        homeFolder: 'C:\\Users\\ana',
        vaultFolder: 'C:\\Users\\ana\\AppData\\vault',
      },
    );

    expect(message).toContain('Delete ~\\AppData\\vault ');
  });

  it('matches the Windows home folder whatever its letter case', () => {
    const message = describeVaultFailure(
      { kind: 'key-missing' },
      {
        ...context,
        platform: 'win32',
        homeFolder: 'C:\\Users\\ana',
        vaultFolder: 'c:\\users\\ANA\\AppData\\vault',
      },
    );
    const other = describeVaultFailure(
      { kind: 'key-missing' },
      {
        ...context,
        platform: 'linux',
        homeFolder: '/home/ana',
        vaultFolder: '/HOME/ana/vault',
      },
    );

    expect(message).toContain('Delete ~\\AppData\\vault ');
    expect(other).toContain('Delete /HOME/ana/vault ');
  });

  it('cuts an over-long label in the legacy-provider message only', () => {
    const label = 'A'.repeat(60);
    const message = describeVaultFailure(
      { kind: 'legacy-provider-unavailable' },
      { ...context, label },
    );

    expect(message).toContain(`"${'A'.repeat(27)}…"`);
    expect(message).not.toContain('A'.repeat(28));
    expect(legacyProviderMessage(label)).toContain(label);
  });

  it('prints the same legacy-provider text as the generated script', () => {
    const message = legacyProviderMessage('FNMT personal');

    expect(certificatePrelude).toContain(
      `'The certificate "' + label + '" ${message.slice(message.indexOf('needs'))}'`,
    );
  });

  it('falls back to neutral wording when the context lacks a label', () => {
    const bare: MessageContext = { platform: 'linux', vaultFolder: '/v' };

    expect(
      describeVaultFailure({ kind: 'certificate-expired' }, bare),
    ).toContain('"this certificate"');
    expect(describeVaultFailure({ kind: 'file-missing' }, bare)).toBe(
      'No file at the given path.',
    );
  });

  it('words the expiring-soon warning', () => {
    expect(expiringSoonMessage('FNMT', 12)).toBe(
      'The certificate "FNMT" expires in 12 days.',
    );
    expect(expiringSoonMessage('FNMT', 1)).toBe(
      'The certificate "FNMT" expires in 1 day.',
    );
    expect(expiringSoonMessage('FNMT', 0)).toBe(
      'The certificate "FNMT" expires today.',
    );
  });
});
