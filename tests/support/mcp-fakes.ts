import type {
  ActivityLog,
  ClientStore,
} from '../../src/mcp-server/application/ports/mcp-storage.ts';
import type { ActivityEntry } from '../../src/mcp-server/domain/activity-entry.ts';
import type { McpClient } from '../../src/mcp-server/domain/client-permissions.ts';

export interface MemoryClientStore extends ClientStore {
  clients: readonly McpClient[];
  /** Set to make every read and update reject. */
  failure: Error | null;
}

export function memoryClientStore(
  initial: readonly McpClient[] = [],
): MemoryClientStore {
  const store: MemoryClientStore = {
    clients: initial,
    failure: null,
    read: () =>
      store.failure === null
        ? Promise.resolve(store.clients)
        : Promise.reject(store.failure),
    update: (change) => {
      if (store.failure !== null) return Promise.reject(store.failure);
      store.clients = change(store.clients);
      return Promise.resolve(store.clients);
    },
  };
  return store;
}

export interface MemoryActivityLog extends ActivityLog {
  readonly entries: ActivityEntry[];
  failure: Error | null;
}

export function memoryActivityLog(): MemoryActivityLog {
  const log: MemoryActivityLog = {
    entries: [],
    failure: null,
    append: (entry) => {
      if (log.failure !== null) return Promise.reject(log.failure);
      log.entries.push(entry);
      return Promise.resolve();
    },
    recent: (limit) =>
      Promise.resolve(
        log.entries.slice(Math.max(0, log.entries.length - limit)),
      ),
  };
  return log;
}

/** A client the owner allowed, with the given grants. */
export function allowedClient(
  grants: McpClient['grants'] = { read: true, replay: true, edit: false },
  key = 'claude-code',
): McpClient {
  return {
    key,
    name: key,
    status: 'allowed',
    grants,
    firstSeenAt: '2026-12-09T09:00:00.000Z',
    lastSeenAt: '2026-12-09T09:00:00.000Z',
  };
}
