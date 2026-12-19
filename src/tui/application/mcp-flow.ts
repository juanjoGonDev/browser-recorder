import type { McpScreen } from '../domain/app-state.ts';
import type { McpPermissionView } from '../domain/app-views.ts';
import { messageOf, type ControllerDeps } from './controller-deps.ts';
import type { Handlers } from './intent-handlers.ts';

export interface McpFlow {
  /** Opens the MCP screen and loads it. */
  show(): Promise<void>;
  /** On a timer: picks up a client that just connected. */
  refresh(): Promise<void>;
  toggleGrant(permission: McpPermissionView): Promise<void>;
  revoke(): Promise<void>;
  beginForget(): void;
  /** The y/n answer to the question the screen is asking. */
  answer(isYes: boolean): Promise<void>;
  showConnect(): void;
  /** Esc: leaves the open mode, then the screen. */
  cancel(): void;
}

export type McpHandlers = Pick<
  Handlers,
  'toggle-grant' | 'revoke-client' | 'begin-forget' | 'show-connect'
>;

/** The intents that mean something on the MCP screen. */
export function mcpHandlers(flow: McpFlow): McpHandlers {
  return {
    'toggle-grant': (intent) => flow.toggleGrant(intent.permission),
    'revoke-client': () => flow.revoke(),
    'begin-forget': () => {
      flow.beginForget();
    },
    'show-connect': () => {
      flow.showConnect();
    },
  };
}

export function createMcpFlow(deps: ControllerDeps): McpFlow {
  return new StoreMcpFlow(deps);
}

class StoreMcpFlow implements McpFlow {
  private readonly deps: ControllerDeps;

  constructor(deps: ControllerDeps) {
    this.deps = deps;
  }

  async show(): Promise<void> {
    this.deps.store.dispatch({ type: 'navigate', target: 'mcp' });
    await this.load();
  }

  /** A prompt is about the client it opened on: the list holds still. */
  async refresh(): Promise<void> {
    if (this.screen()?.mode === 'browse') await this.load();
  }

  async toggleGrant(permission: McpPermissionView): Promise<void> {
    if (permission === 'edit' && this.isEditOff()) {
      this.askToGrantEdit();
      return;
    }
    await this.change((key) =>
      this.deps.services.mcp.toggleGrant(key, permission),
    );
  }

  async revoke(): Promise<void> {
    await this.change((key) => this.deps.services.mcp.revoke(key));
  }

  beginForget(): void {
    if (this.selectedKey() === null) return;
    this.deps.store.dispatch({ type: 'mcp-mode', mode: 'confirm-forget' });
  }

  async answer(isYes: boolean): Promise<void> {
    const key = this.selectedKey();
    const mode = this.screen()?.mode;
    this.deps.store.dispatch({ type: 'mcp-mode', mode: 'browse' });
    if (!isYes || key === null) return;
    if (mode === 'confirm-edit') {
      await this.change(() => this.deps.services.mcp.toggleGrant(key, 'edit'));
    } else {
      await this.change(() => this.deps.services.mcp.forget(key));
    }
  }

  /** Turning edit on reveals typed text: the owner is asked first. */
  private askToGrantEdit(): void {
    this.deps.store.dispatch({ type: 'mcp-mode', mode: 'confirm-edit' });
  }

  private isEditOff(): boolean {
    const screen = this.screen();
    const client = screen?.view.clients[screen.selected];
    return client !== undefined && !client.grants.edit;
  }

  showConnect(): void {
    this.deps.store.dispatch({ type: 'mcp-mode', mode: 'connect' });
  }

  cancel(): void {
    const { store } = this.deps;
    if (this.screen()?.mode === 'browse') {
      store.dispatch({ type: 'navigate', target: 'main-menu' });
    } else {
      store.dispatch({ type: 'mcp-mode', mode: 'browse' });
    }
  }

  private async change(apply: (key: string) => Promise<void>): Promise<void> {
    const key = this.selectedKey();
    if (key === null) return;
    try {
      await apply(key);
      await this.load();
    } catch (error) {
      this.deps.store.dispatch({
        type: 'mcp-error',
        message: messageOf(error),
      });
    }
  }

  private async load(): Promise<void> {
    const { store, services } = this.deps;
    try {
      store.dispatch({ type: 'mcp-loaded', view: await services.mcp.load() });
    } catch (error) {
      store.dispatch({ type: 'mcp-error', message: messageOf(error) });
    }
  }

  private selectedKey(): string | null {
    const screen = this.screen();
    return screen?.view.clients[screen.selected]?.key ?? null;
  }

  private screen(): McpScreen | null {
    const { screen } = this.deps.store.getState();
    return screen.kind === 'mcp' ? screen : null;
  }
}
