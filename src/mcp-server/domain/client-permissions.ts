import { sanitize } from '../../shared/domain/terminal-text.ts';

/** What a client may be allowed to do, one switch each in the TUI. */
export type McpPermission = 'read' | 'replay' | 'edit';

export type McpClientStatus = 'pending' | 'allowed' | 'revoked';

export type McpGrants = Readonly<Record<McpPermission, boolean>>;

/**
 * A client as the owner sees it. It is known by the name it announces in
 * `initialize`: a consent record, not an identity proof.
 */
export interface McpClient {
  /** The lowercased, trimmed announced name. */
  readonly key: string;
  /** The announced name as it was last shown, safe for a terminal. */
  readonly name: string;
  readonly status: McpClientStatus;
  readonly grants: McpGrants;
  readonly firstSeenAt: string;
  readonly lastSeenAt: string;
}

export type Access =
  | { readonly kind: 'granted' }
  | {
      readonly kind: 'denied';
      readonly reason: 'pending' | 'revoked' | 'not-granted';
      /** What the call needed and the client lacks; all of it when unknown. */
      readonly missing: readonly McpPermission[];
    };

/** A client that keeps changing its name cannot grow the file past this. */
export const MAX_CLIENTS = 50;
const MAX_NAME_LENGTH = 100;
const UNNAMED_CLIENT = 'unnamed client';
const FILE_VERSION = 1;
const NO_GRANTS: McpGrants = { read: false, replay: false, edit: false };
const STATUSES: readonly McpClientStatus[] = ['pending', 'allowed', 'revoked'];
const PERMISSION_LABELS: Readonly<Record<McpPermission, string>> = {
  read: 'Read',
  replay: 'Replay',
  edit: 'Edit',
};

/** The announced name as the owner sees it; never empty. */
export function clientNameOf(name: string): string {
  const shown = sanitize(name.trim()).slice(0, MAX_NAME_LENGTH);
  return shown === '' ? UNNAMED_CLIENT : shown;
}

export function clientKeyOf(name: string): string {
  return clientNameOf(name).toLowerCase();
}

export function findClient(
  clients: readonly McpClient[],
  key: string,
): McpClient | undefined {
  return clients.find((client) => client.key === key);
}

function replaceClient(
  clients: readonly McpClient[],
  key: string,
  change: (client: McpClient) => McpClient,
): readonly McpClient[] {
  return clients.map((client) =>
    client.key === key ? change(client) : client,
  );
}

/**
 * The list after a client announced itself: a known one keeps its decision,
 * an unknown one is added pending, unless the list is full.
 */
export function identifyClient(
  clients: readonly McpClient[],
  name: string,
  nowIso: string,
): readonly McpClient[] {
  const key = clientKeyOf(name);
  const seen = { name: clientNameOf(name), lastSeenAt: nowIso };
  if (findClient(clients, key) !== undefined) {
    return replaceClient(clients, key, (client) => ({ ...client, ...seen }));
  }
  if (clients.length >= MAX_CLIENTS) return clients;
  return [
    ...clients,
    { key, ...seen, status: 'pending', grants: NO_GRANTS, firstSeenAt: nowIso },
  ];
}

/** A switch in the menu is the owner's decision: the client is allowed. */
export function toggleGrant(
  clients: readonly McpClient[],
  key: string,
  permission: McpPermission,
): readonly McpClient[] {
  return replaceClient(clients, key, (client) => ({
    ...client,
    status: 'allowed',
    grants: { ...client.grants, [permission]: !client.grants[permission] },
  }));
}

/** Every grant goes, so allowing it again starts from nothing. */
export function revokeClient(
  clients: readonly McpClient[],
  key: string,
): readonly McpClient[] {
  return replaceClient(clients, key, (client) => ({
    ...client,
    status: 'revoked',
    grants: NO_GRANTS,
  }));
}

/** Its next connection is pending again, as a new client. */
export function forgetClient(
  clients: readonly McpClient[],
  key: string,
): readonly McpClient[] {
  return clients.filter((client) => client.key !== key);
}

/**
 * An unknown client is treated as pending: it has not been approved. A call
 * is granted only when the client holds every permission it needs.
 */
export function accessOf(
  client: McpClient | undefined,
  permissions: readonly McpPermission[],
): Access {
  if (client === undefined || client.status === 'pending') {
    return { kind: 'denied', reason: 'pending', missing: permissions };
  }
  if (client.status === 'revoked') {
    return { kind: 'denied', reason: 'revoked', missing: permissions };
  }
  const missing = permissions.filter(
    (permission) => !client.grants[permission],
  );
  return missing.length === 0
    ? { kind: 'granted' }
    : { kind: 'denied', reason: 'not-granted', missing };
}

function quotedLabels(missing: readonly McpPermission[]): string {
  return missing
    .map((permission) => `"${PERMISSION_LABELS[permission]}"`)
    .join(' and ');
}

/** What the model reads: enough for it to tell the user what to do. */
export function denialMessage(
  clientName: string,
  missing: readonly McpPermission[],
  reason: Extract<Access, { kind: 'denied' }>['reason'],
): string {
  const quoted = `"${clientName}"`;
  if (reason === 'revoked') {
    return `The user revoked the access of ${quoted} to browser-recorder. Only the user can allow it again, from browser-recorder > MCP.`;
  }
  const opening =
    reason === 'pending'
      ? `browser-recorder has not approved ${quoted} yet.`
      : `${quoted} does not have the ${quotedLabels(missing)} permission in browser-recorder.`;
  return `${opening} Ask the user to run browser-recorder, open "MCP" and turn on ${quotedLabels(missing)} for ${quoted}; it applies to the next call.`;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function grantsOf(value: unknown): McpGrants {
  const raw = isRecord(value) ? value : {};
  return {
    read: raw['read'] === true,
    replay: raw['replay'] === true,
    edit: raw['edit'] === true,
  };
}

/** An unknown status is denied: the file is not trusted to widen access. */
function parseClient(value: unknown): McpClient | null {
  if (!isRecord(value) || typeof value['key'] !== 'string') return null;
  if (value['key'] === '') return null;
  const status = STATUSES.find((known) => known === value['status']);
  const isKnownStatus = status !== undefined;
  return {
    key: value['key'],
    name: clientNameOf(textOf(value['name'])),
    status: status ?? 'pending',
    grants: isKnownStatus ? grantsOf(value['grants']) : NO_GRANTS,
    firstSeenAt: textOf(value['firstSeenAt']),
    lastSeenAt: textOf(value['lastSeenAt']),
  };
}

/** The stored file read tolerantly: whatever is not a client is dropped. */
export function parseClients(raw: unknown): readonly McpClient[] {
  if (!isRecord(raw) || raw['version'] !== FILE_VERSION) return [];
  const entries = raw['clients'];
  if (!Array.isArray(entries)) return [];
  const clients: McpClient[] = [];
  for (const entry of entries) {
    const parsed = parseClient(entry);
    const isTaken =
      parsed !== null && findClient(clients, parsed.key) !== undefined;
    if (parsed !== null && !isTaken) clients.push(parsed);
  }
  return clients.slice(0, MAX_CLIENTS);
}

/** What the stored file turned out to be. */
export type StoredClients =
  | { readonly kind: 'clients'; readonly clients: readonly McpClient[] }
  /** Written by a newer version: neither trusted nor overwritten. */
  | { readonly kind: 'newer' }
  /** Not a grants file this or any version writes: kept aside, not lost. */
  | { readonly kind: 'damaged' };

export function readClientsFile(text: string): StoredClients {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { kind: 'damaged' };
  }
  const version = isRecord(raw) ? raw['version'] : undefined;
  if (version === FILE_VERSION) {
    return { kind: 'clients', clients: parseClients(raw) };
  }
  const isNewer = typeof version === 'number' && version > FILE_VERSION;
  return isNewer ? { kind: 'newer' } : { kind: 'damaged' };
}

export function serializeClients(clients: readonly McpClient[]): string {
  return `${JSON.stringify({ version: FILE_VERSION, clients }, null, 2)}\n`;
}
