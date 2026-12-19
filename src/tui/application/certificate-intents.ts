import type { Handlers } from './intent-handlers.ts';
import type { AppStore } from './app-store.ts';
import type { CertificatesFlow } from './certificates-flow.ts';
import type { LibraryFlow } from './library-flow.ts';

export type CertificateHandlers = Pick<
  Handlers,
  'begin-import' | 'begin-delete' | 'begin-certificate-assign'
>;

/** The intents that mean something on the certificates screen. */
export function certificateHandlers(
  store: AppStore,
  flows: {
    readonly certificates: CertificatesFlow;
    readonly library: LibraryFlow;
  },
): CertificateHandlers {
  return {
    'begin-import': () => {
      store.dispatch({ type: 'begin-certificate-import' });
    },
    'begin-delete': () => {
      if (store.getState().screen.kind === 'certificates') {
        return flows.certificates.beginDelete();
      }
      store.dispatch({ type: 'begin-delete' });
      return undefined;
    },
    'begin-certificate-assign': () => flows.library.beginCertificateAssign(),
  };
}
