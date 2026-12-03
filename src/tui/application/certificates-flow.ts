import type {
  CertificatesScreen,
  ImportLabelMode,
  ImportSourceMode,
} from '../domain/app-state.ts';
import { messageOf, type ControllerDeps } from './controller-deps.ts';

const PATH_REQUIRED_MESSAGE =
  'Enter the path of a .p12 or .pfx certificate file.';

export interface CertificatesFlow {
  /** Opens the certificates screen and loads it. */
  show(): Promise<void>;
  /** Enter: inspects (step 1), saves (step 2) or renames. */
  submit(): Promise<void>;
  /** Opens the delete prompt with the number of recordings that use it. */
  beginDelete(): Promise<void>;
  answerDelete(isYes: boolean): Promise<void>;
  /** Esc inside a mode: discards a pending import and returns to the list. */
  cancel(): void;
  /** Drops the pending import held by the vault, if the screen has one. */
  discardPending(): void;
}

export function createCertificatesFlow(deps: ControllerDeps): CertificatesFlow {
  return new StoreCertificatesFlow(deps);
}

class StoreCertificatesFlow implements CertificatesFlow {
  private readonly deps: ControllerDeps;

  constructor(deps: ControllerDeps) {
    this.deps = deps;
  }

  async show(): Promise<void> {
    this.deps.store.dispatch({ type: 'navigate', target: 'certificates' });
    await this.load();
  }

  async submit(): Promise<void> {
    const mode = this.screen()?.mode;
    if (mode?.kind === 'import-source') await this.inspect(mode);
    else if (mode?.kind === 'import-label') await this.commit(mode);
    else if (mode?.kind === 'rename') await this.rename(mode.id, mode.field);
  }

  async beginDelete(): Promise<void> {
    const entry = this.selected();
    if (entry === null) return;
    try {
      const assignedCount = await this.deps.services.certificates.countAssigned(
        entry.id,
      );
      this.deps.store.dispatch({
        type: 'certificate-delete-requested',
        id: entry.id,
        label: entry.label,
        assignedCount,
      });
    } catch (error) {
      this.fail(messageOf(error));
    }
  }

  async answerDelete(isYes: boolean): Promise<void> {
    const mode = this.screen()?.mode;
    this.deps.store.dispatch({ type: 'cancel-mode' });
    if (!isYes || mode?.kind !== 'confirm-delete') return;
    try {
      await this.deps.services.certificates.remove(mode.id);
      await this.load();
    } catch (error) {
      this.fail(messageOf(error));
    }
  }

  cancel(): void {
    this.discardPending();
    this.deps.store.dispatch({ type: 'cancel-mode' });
  }

  discardPending(): void {
    const mode = this.screen()?.mode;
    if (mode?.kind === 'import-label') {
      this.deps.services.certificates.discardImport(mode.token);
    }
  }

  /** The password leaves the state before the call and lives only in it. */
  private async inspect(mode: ImportSourceMode): Promise<void> {
    const path = mode.path.value.trim();
    if (path === '') {
      this.fail(PATH_REQUIRED_MESSAGE);
      return;
    }
    const password = mode.password.value;
    const { store, services } = this.deps;
    store.dispatch({ type: 'import-password-cleared' });
    try {
      const pending = await services.certificates.inspectImport({
        path,
        password,
      });
      if (this.screen()?.mode.kind !== 'import-source') {
        services.certificates.discardImport(pending.token);
        return;
      }
      store.dispatch({
        type: 'import-inspected',
        token: pending.token,
        suggestedLabel: pending.suggestedLabel,
        preview: pending.preview,
      });
    } catch (error) {
      this.fail(messageOf(error));
    }
  }

  private async commit(mode: ImportLabelMode): Promise<void> {
    const { services, store } = this.deps;
    const label = mode.label.value.trim();
    const invalid = services.certificates.validateLabel(label);
    if (invalid !== null) {
      this.fail(invalid);
      return;
    }
    try {
      const added = await services.certificates.commitImport(mode.token, label);
      store.dispatch({ type: 'cancel-mode' });
      await this.load(added.id);
    } catch (error) {
      this.fail(messageOf(error));
    }
  }

  private async rename(
    id: string,
    field: { readonly value: string },
  ): Promise<void> {
    const { services, store } = this.deps;
    const label = field.value.trim();
    const invalid = services.certificates.validateLabel(label);
    if (invalid !== null) {
      this.fail(invalid);
      return;
    }
    try {
      await services.certificates.rename(id, label);
      store.dispatch({ type: 'cancel-mode' });
      await this.load(id);
    } catch (error) {
      this.fail(messageOf(error));
    }
  }

  private selected() {
    const screen = this.screen();
    return screen?.entries[screen.cursor.selected] ?? null;
  }

  private screen(): CertificatesScreen | null {
    const { screen } = this.deps.store.getState();
    return screen.kind === 'certificates' ? screen : null;
  }

  private fail(message: string): void {
    this.deps.store.dispatch({ type: 'certificates-error', message });
  }

  private async load(selectId?: string): Promise<void> {
    try {
      const entries = await this.deps.services.certificates.list();
      this.deps.store.dispatch({
        type: 'certificates-loaded',
        entries,
        ...(selectId === undefined ? {} : { selectId }),
      });
    } catch (error) {
      this.fail(messageOf(error));
    }
  }
}
