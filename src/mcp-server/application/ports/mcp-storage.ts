import type { ActivityEntry } from '../../domain/activity-entry.ts';
import type { McpClient } from '../../domain/client-permissions.ts';

/** The clients and their grants, shared by the server and the TUI. */
export interface ClientStore {
  /** The stored clients; a missing or unreadable file is no client. */
  read(): Promise<readonly McpClient[]>;
  /**
   * Reads the file again, applies `change` and writes the result, so a
   * change made by another process meanwhile is kept.
   */
  update(
    change: (clients: readonly McpClient[]) => readonly McpClient[],
  ): Promise<readonly McpClient[]>;
}

/** Every tool call, newest last, bounded by the adapter. */
export interface ActivityLog {
  append(entry: ActivityEntry): Promise<void>;
  /** The newest `limit` entries, oldest first. */
  recent(limit: number): Promise<readonly ActivityEntry[]>;
}
