import { RECORDED_TIMING } from '../../shared/domain/replay-timing.ts';
import type { Screen } from './app-state.ts';
import type { MenuTarget } from './intent.ts';
import { blankCertificates } from './reduce-certificates.ts';
import { blankForm } from './reduce-form.ts';
import { blankChanges } from './reduce-changes.ts';
import { blankMcp } from './reduce-mcp.ts';

/** The screen a menu target opens, before any data has loaded. */
export function screenFor(target: MenuTarget): Screen {
  switch (target) {
    case 'main-menu':
      return { kind: 'main-menu', selected: 0 };
    case 'new-recording':
      return blankForm();
    case 'certificates':
      return blankCertificates();
    case 'mcp':
      return blankMcp();
    case 'changes':
      return blankChanges();
    case 'library':
      return {
        kind: 'library',
        entries: [],
        cursor: { selected: 0, top: 0 },
        mode: { kind: 'browse' },
        error: null,
        certificateNotice: null,
        isLoading: true,
        timing: RECORDED_TIMING,
      };
  }
}
