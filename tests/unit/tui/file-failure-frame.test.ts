import { describe, expect, it } from 'vitest';

import {
  describeVaultFailure,
  type MessageContext,
} from '../../../src/composition/certificate-messages.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';

const HOME = '/Users/juanjogonzalez';
const ICLOUD_PATH = `${HOME}/Library/Mobile Documents/com~apple~CloudDocs/Certificados/2026/FNMT/Representante legal de la empresa.p12`;
const CONTEXT: MessageContext = {
  platform: 'darwin',
  homeFolder: HOME,
  vaultFolder: `${HOME}/Library/Application Support/browser-recorder/certificates`,
  typedPath: ICLOUD_PATH,
};

function importFrame(error: string, focus: 'path' | 'password'): string {
  const state: AppState = {
    ...initialState(),
    screen: {
      kind: 'certificates',
      entries: [],
      cursor: { selected: 0, top: 0 },
      mode: {
        kind: 'import-source',
        path: emptyField(ICLOUD_PATH),
        password: emptyField('secret'),
        focus,
      },
      error,
    },
  };
  return renderApp(state, { columns: 40, rows: 10 }, false)
    .join(' ')
    .replace(/[│╭╮╰╯─]/gu, ' ')
    .replace(/\s+/gu, ' ');
}

describe('src/composition/certificate-messages.ts file failures in the import form', () => {
  it('keeps the reason of a permission error for a path of over 120 characters', () => {
    expect(ICLOUD_PATH.length).toBeGreaterThan(120);
    const error = describeVaultFailure({ kind: 'file-denied' }, CONTEXT);
    for (const focus of ['path', 'password'] as const) {
      const text = importFrame(error, focus);
      expect(text).toContain('Permission denied');
      expect(text).toContain('~/Library/Mobile');
    }
  });

  it('keeps the reason of a missing file for the same path', () => {
    const error = describeVaultFailure({ kind: 'file-missing' }, CONTEXT);
    const text = importFrame(error, 'path');
    expect(text).toContain('No file at ~/Library/Mobile');
  });

  it('leads with the reason and shows the home folder as ~', () => {
    expect(describeVaultFailure({ kind: 'file-denied' }, CONTEXT)).toBe(
      `Permission denied reading ~${ICLOUD_PATH.slice(HOME.length)}.`,
    );
  });

  it('shows a path outside the home folder unchanged', () => {
    const outside = { ...CONTEXT, typedPath: '/mnt/usb/cert.p12' };
    expect(describeVaultFailure({ kind: 'file-missing' }, outside)).toBe(
      'No file at /mnt/usb/cert.p12.',
    );
    expect(describeVaultFailure({ kind: 'file-denied' }, outside)).toBe(
      'Permission denied reading /mnt/usb/cert.p12.',
    );
  });

  it('does not shorten a folder that only shares the home name prefix', () => {
    const sibling = { ...CONTEXT, typedPath: `${HOME}2/cert.p12` };
    expect(describeVaultFailure({ kind: 'file-missing' }, sibling)).toBe(
      `No file at ${HOME}2/cert.p12.`,
    );
  });
});
