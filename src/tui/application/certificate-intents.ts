import type { Handlers } from './intent-handlers.ts';
import type { AppStore } from './app-store.ts';
import type { CertificatesFlow } from './certificates-flow.ts';

export type CertificateHandlers = Pick<
  Handlers,
  'begin-import' | 'begin-delete'
>;

/** The intents that mean something on the certificates screen. */
export function certificateHandlers(
  store: AppStore,
  certificates: CertificatesFlow,
): CertificateHandlers {
  return {
    'begin-import': () => {
      store.dispatch({ type: 'begin-certificate-import' });
    },
    'begin-delete': () => {
      if (store.getState().screen.kind === 'certificates') {
        return certificates.beginDelete();
      }
      store.dispatch({ type: 'begin-delete' });
      return undefined;
    },
  };
}
