import type { ChangesScreen } from '../domain/app-state.ts';
import { messageOf, type ControllerDeps } from './controller-deps.ts';
import type { Handlers } from './intent-handlers.ts';
import type { McpFlow } from './mcp-flow.ts';

const RESTORED = 'Restored the version before this change.';

export interface ChangesFlow {
  /** Opens the Changes screen and loads it. */
  show(): Promise<void>;
  /** Enter: opens the selected change. */
  submit(): void;
  /** `r`: asks before putting back the version before the selected change. */
  beginRestore(): void;
  /** The y/n answer to the restore question. */
  answer(isYes: boolean): Promise<void>;
  /** Esc: the detail, then the list, then the MCP screen. */
  cancel(): Promise<void> | undefined;
}

export type ChangesHandlers = Pick<Handlers, 'show-changes' | 'begin-restore'>;

export function changesHandlers(flow: ChangesFlow): ChangesHandlers {
  return {
    'show-changes': () => flow.show(),
    'begin-restore': () => {
      flow.beginRestore();
    },
  };
}

export function createChangesFlow(
  deps: ControllerDeps,
  mcp: McpFlow,
): ChangesFlow {
  return new StoreChangesFlow(deps, mcp);
}

class StoreChangesFlow implements ChangesFlow {
  private readonly deps: ControllerDeps;
  private readonly mcp: McpFlow;

  constructor(deps: ControllerDeps, mcp: McpFlow) {
    this.deps = deps;
    this.mcp = mcp;
  }

  async show(): Promise<void> {
    this.deps.store.dispatch({ type: 'navigate', target: 'changes' });
    await this.load(null);
  }

  submit(): void {
    const screen = this.screen();
    if (screen?.mode !== 'list' || screen.entries.length === 0) return;
    this.deps.store.dispatch({ type: 'changes-mode', mode: 'detail' });
  }

  beginRestore(): void {
    if (this.selected() === null) return;
    this.deps.store.dispatch({ type: 'changes-mode', mode: 'confirm-restore' });
  }

  async answer(isYes: boolean): Promise<void> {
    const change = this.selected();
    const { store, services } = this.deps;
    if (!isYes || change === null) {
      store.dispatch({ type: 'changes-mode', mode: 'list' });
      return;
    }
    try {
      await services.mcp.restore(change.slug, change.file);
    } catch (error) {
      store.dispatch({ type: 'changes-mode', mode: 'list' });
      store.dispatch({ type: 'changes-error', message: messageOf(error) });
      return;
    }
    await this.load(RESTORED);
  }

  cancel(): Promise<void> | undefined {
    const mode = this.screen()?.mode;
    if (mode === 'list') return this.mcp.show();
    this.deps.store.dispatch({ type: 'changes-mode', mode: 'list' });
    return undefined;
  }

  private async load(notice: string | null): Promise<void> {
    const { store, services } = this.deps;
    try {
      const entries = await services.mcp.changes();
      store.dispatch({ type: 'changes-loaded', entries, notice });
    } catch (error) {
      store.dispatch({ type: 'changes-error', message: messageOf(error) });
    }
  }

  private selected() {
    const screen = this.screen();
    return screen?.entries[screen.selected] ?? null;
  }

  private screen(): ChangesScreen | null {
    const { screen } = this.deps.store.getState();
    return screen.kind === 'changes' ? screen : null;
  }
}
