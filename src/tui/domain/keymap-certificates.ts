import type { AssignCertificateMode, CertificatesScreen } from './app-state.ts';
import type { Intent } from './intent.ts';
import type { KeyInput } from './key-input.ts';
import {
  CONFIRM_KEYS,
  FORM_KEYS,
  LIST_KEYS,
  OPEN_MENU,
  PICKER_KEYS,
  QUIT,
  RENAME_KEYS,
  lookup,
  textOr,
  type KeyTable,
} from './key-tables.ts';

const BROWSE_KEYS: KeyTable = {
  ...LIST_KEYS,
  i: { kind: 'begin-import' },
  r: { kind: 'begin-rename' },
  d: { kind: 'begin-delete' },
  escape: OPEN_MENU,
  q: QUIT,
};

/** Step 1 edits the path and the password; step 2 and rename edit one label. */
export function forCertificates(
  screen: CertificatesScreen,
  key: KeyInput,
): Intent | null {
  switch (screen.mode.kind) {
    case 'browse':
      return lookup(BROWSE_KEYS, key);
    case 'import-source':
      return textOr(FORM_KEYS, key);
    case 'import-label':
    case 'rename':
      return textOr(RENAME_KEYS, key);
    case 'confirm-delete':
      return lookup(CONFIRM_KEYS, key);
  }
}

/** The certificate cycles; the origins are typed text. */
export function forAssignCertificate(
  mode: AssignCertificateMode,
  key: KeyInput,
): Intent | null {
  return mode.focus === 'certificate'
    ? lookup(PICKER_KEYS, key)
    : textOr(FORM_KEYS, key);
}
