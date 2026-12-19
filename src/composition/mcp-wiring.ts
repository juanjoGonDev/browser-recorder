import { join } from 'node:path';
import type { Readable } from 'node:stream';

import type { InterruptSignals } from '../cli/application/ports/interrupt-signals.ts';
import { createNodeActivityLog } from '../mcp-server/adapters/node-activity-log.ts';
import { createNodeClientStore } from '../mcp-server/adapters/node-client-store.ts';
import {
  createStdioLineTransport,
  type WritableLines,
} from '../mcp-server/adapters/stdio-line-transport.ts';
import { createMcpSession } from '../mcp-server/application/mcp-session.ts';
import type {
  ActivityLog,
  ClientStore,
} from '../mcp-server/application/ports/mcp-storage.ts';
import type { RecordingEdits } from '../script-library/application/recording-edits.ts';
import type { RecorderTools } from '../mcp-server/application/ports/recorder-tools.ts';
import type { RecordingEditor } from '../mcp-server/application/ports/recording-editor.ts';
import { serveMcp } from '../mcp-server/application/serve-mcp.ts';
import { createToolCalls } from '../mcp-server/application/tool-calls.ts';
import { createToolHandlers } from '../mcp-server/application/tool-handlers.ts';
import {
  forgetClient,
  revokeClient,
  toggleGrant,
} from '../mcp-server/domain/client-permissions.ts';
import {
  connectSnippets,
  type ConnectPaths,
} from '../mcp-server/domain/connect-snippets.ts';
import { atomicWriteFile } from '../script-library/adapters/atomic-write-file.ts';
import type { AppServices } from '../tui/application/ports/app-services.ts';

const MCP_FOLDER = 'mcp';
const EXIT_SUCCESS = 0;
/** What the TUI shows of the activity: a screenful, newest last. */
const SHOWN_ACTIVITY = 50;

interface McpStores {
  readonly clients: ClientStore;
  readonly activity: ActivityLog;
}

/** One folder in app data, shared by the server and the TUI. */
function mcpStores(appDataRoot: string): McpStores {
  const folder = join(appDataRoot, MCP_FOLDER);
  return {
    clients: createNodeClientStore({ folder, atomicWrite: atomicWriteFile }),
    activity: createNodeActivityLog({ folder, atomicWrite: atomicWriteFile }),
  };
}

export interface McpServerDeps {
  readonly appDataRoot: string;
  readonly serverVersion: string;
  readonly tools: RecorderTools;
  readonly editor: RecordingEditor;
  /** A real stream, `process.stdin` in production: it is read as events. */
  readonly input: Readable;
  /** stdout: nothing else in the process may write to it. */
  readonly output: WritableLines;
  readonly signals: InterruptSignals;
  readonly now: () => Date;
}

/**
 * Serves one client over stdio until its input ends or the process is told
 * to stop; either way running calls are cancelled and awaited first.
 */
export async function runMcpServer(deps: McpServerDeps): Promise<number> {
  const { clients, activity } = mcpStores(deps.appDataRoot);
  const transport = createStdioLineTransport(deps.input, deps.output);
  const tools = createToolCalls({
    handlers: createToolHandlers(deps.tools, deps.editor),
    clients,
    activity,
    now: deps.now,
  });
  const session = createMcpSession({
    serverVersion: deps.serverVersion,
    clients,
    tools,
    now: deps.now,
  });
  const stopListening = deps.signals.listen(() => {
    transport.close();
  });
  try {
    await serveMcp(transport, session);
  } finally {
    try {
      stopListening();
    } finally {
      await deps.tools.dispose();
    }
  }
  return EXIT_SUCCESS;
}

const SHOWN_CHANGES = 200;

export interface McpAppServicesDeps {
  readonly appDataRoot: string;
  readonly connect: ConnectPaths;
  /** The history of changes, which the Changes screen lists and restores from. */
  readonly edits: Pick<RecordingEdits, 'changes' | 'restore'>;
}

/** The TUI's MCP screen over the same files the server reads at every call. */
export function createMcpAppServices(
  deps: McpAppServicesDeps,
): AppServices['mcp'] {
  const { clients, activity } = mcpStores(deps.appDataRoot);
  const connect = connectSnippets(deps.connect);
  return {
    load: async () => ({
      clients: (await clients.read()).map(
        ({ key, name, status, grants, lastSeenAt }) => ({
          key,
          name,
          status,
          grants,
          lastSeenAt,
        }),
      ),
      activity: await activity.recent(SHOWN_ACTIVITY),
      connect,
    }),
    toggleGrant: async (key, permission) => {
      await clients.update((all) => toggleGrant(all, key, permission));
    },
    revoke: async (key) => {
      await clients.update((all) => revokeClient(all, key));
    },
    forget: async (key) => {
      await clients.update((all) => forgetClient(all, key));
    },
    changes: () => deps.edits.changes(SHOWN_CHANGES),
    restore: async (slug, file) => {
      await deps.edits.restore(slug, file);
    },
  };
}
