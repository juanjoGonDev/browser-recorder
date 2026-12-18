import { describe, expect, it } from 'vitest';

import {
  MAX_CLIENTS,
  accessOf,
  clientKeyOf,
  denialMessage,
  findClient,
  forgetClient,
  identifyClient,
  parseClients,
  readClientsFile,
  revokeClient,
  serializeClients,
  toggleGrant,
  type McpClient,
} from '../../../src/mcp-server/domain/client-permissions.ts';

const FIRST = '2026-12-09T10:00:00.000Z';
const LATER = '2026-12-09T11:00:00.000Z';

function client(overrides: Partial<McpClient> = {}): McpClient {
  return {
    key: 'claude-code',
    name: 'claude-code',
    status: 'allowed',
    grants: { read: true, replay: false, edit: false },
    firstSeenAt: FIRST,
    lastSeenAt: FIRST,
    ...overrides,
  };
}

describe('src/mcp-server/domain/client-permissions.ts', () => {
  describe('clientKeyOf', () => {
    it('matches a name whatever its case and surrounding spaces', () => {
      expect(clientKeyOf('  Claude-Code ')).toBe('claude-code');
      expect(clientKeyOf('Cursor')).toBe('cursor');
    });

    it('names a client that announced nothing', () => {
      expect(clientKeyOf('   ')).toBe('unnamed client');
    });

    it('caps a long name', () => {
      expect(clientKeyOf('x'.repeat(500))).toHaveLength(100);
    });
  });

  describe('identifyClient', () => {
    it('stores an unknown client as pending with no grant', () => {
      const clients = identifyClient([], 'Claude-Code', FIRST);

      expect(clients).toStrictEqual([
        {
          key: 'claude-code',
          name: 'Claude-Code',
          status: 'pending',
          grants: { read: false, replay: false, edit: false },
          firstSeenAt: FIRST,
          lastSeenAt: FIRST,
        },
      ]);
    });

    it('keeps the decision of a known client and refreshes when it was seen', () => {
      const known = client({ status: 'revoked' });

      const clients = identifyClient([known], 'CLAUDE-CODE', LATER);

      expect(clients).toStrictEqual([
        { ...known, name: 'CLAUDE-CODE', lastSeenAt: LATER },
      ]);
    });

    it('shows a name with control characters as plain text', () => {
      const [stored] = identifyClient([], 'evil\u001b[2Jname', FIRST);

      expect(stored.name).toBe('evil·[2Jname');
    });

    it('stores no new client once the list is full', () => {
      const full = Array.from({ length: MAX_CLIENTS }, (_, index) =>
        client({ key: `client-${String(index)}` }),
      );

      expect(identifyClient(full, 'one-more', FIRST)).toBe(full);
      expect(identifyClient(full, 'client-3', LATER)).toHaveLength(MAX_CLIENTS);
    });
  });

  describe('grants', () => {
    it('allows a pending client when one of its grants is turned on', () => {
      const pending = client({
        status: 'pending',
        grants: { read: false, replay: false, edit: false },
      });

      const [changed] = toggleGrant([pending], 'claude-code', 'replay');

      expect(changed.status).toBe('allowed');
      expect(changed.grants).toStrictEqual({
        read: false,
        replay: true,
        edit: false,
      });
    });

    it('turns a granted permission off again', () => {
      const [changed] = toggleGrant([client()], 'claude-code', 'read');

      expect(changed.grants).toStrictEqual({
        read: false,
        replay: false,
        edit: false,
      });
    });

    it('revokes a client and turns every grant off', () => {
      const allowed = client({
        grants: { read: true, replay: true, edit: true },
      });

      const [changed] = revokeClient([allowed], 'claude-code');

      expect(changed.status).toBe('revoked');
      expect(changed.grants).toStrictEqual({
        read: false,
        replay: false,
        edit: false,
      });
    });

    it('forgets a client so it is unknown again', () => {
      const other = client({ key: 'cursor', name: 'Cursor' });

      const clients = forgetClient([client(), other], 'claude-code');

      expect(clients).toStrictEqual([other]);
      expect(findClient(clients, 'claude-code')).toBeUndefined();
    });

    it('changes nothing for a key it does not know', () => {
      const clients = [client()];

      expect(toggleGrant(clients, 'nobody', 'read')).toStrictEqual(clients);
      expect(revokeClient(clients, 'nobody')).toStrictEqual(clients);
    });
  });

  describe('the edit grant', () => {
    it('is off for a new client and toggles on and off', () => {
      const [pending] = identifyClient([], 'cursor', FIRST);
      expect(pending.grants.edit).toBe(false);

      const [on] = toggleGrant([pending], 'cursor', 'edit');
      expect(on.grants).toStrictEqual({
        read: false,
        replay: false,
        edit: true,
      });
      const [off] = toggleGrant([on], 'cursor', 'edit');
      expect(off.grants.edit).toBe(false);
    });

    it('is revoked with the other grants', () => {
      const [revoked] = revokeClient(
        [client({ grants: { read: true, replay: true, edit: true } })],
        'claude-code',
      );

      expect(revoked.grants.edit).toBe(false);
    });

    it('reads a file written before it existed as off, and keeps it when stored', () => {
      const old = {
        version: 1,
        clients: [{ ...client(), grants: { read: true, replay: true } }],
      };
      const stored = {
        version: 1,
        clients: [
          client({ grants: { read: true, replay: false, edit: true } }),
        ],
      };

      expect(parseClients(old)[0].grants).toStrictEqual({
        read: true,
        replay: true,
        edit: false,
      });
      expect(parseClients(stored)[0].grants.edit).toBe(true);
    });
  });

  describe('accessOf', () => {
    it('needs every permission and names the missing ones', () => {
      const holder = client({
        grants: { read: true, replay: false, edit: true },
      });

      expect(accessOf(holder, ['edit', 'replay'])).toStrictEqual({
        kind: 'denied',
        reason: 'not-granted',
        missing: ['replay'],
      });
      expect(accessOf(holder, ['read', 'edit'])).toStrictEqual({
        kind: 'granted',
      });
    });

    it('grants an allowed client what it holds and nothing else', () => {
      expect(accessOf(client(), ['read'])).toStrictEqual({ kind: 'granted' });
      expect(accessOf(client(), ['replay'])).toStrictEqual({
        kind: 'denied',
        reason: 'not-granted',
        missing: ['replay'],
      });
    });

    it('denies an unknown, pending or revoked client', () => {
      const granted = { read: true, replay: true, edit: true };

      expect(accessOf(undefined, ['read'])).toStrictEqual({
        kind: 'denied',
        reason: 'pending',
        missing: ['read'],
      });
      expect(
        accessOf(client({ status: 'pending', grants: granted }), ['read']),
      ).toStrictEqual({ kind: 'denied', reason: 'pending', missing: ['read'] });
      expect(
        accessOf(client({ status: 'revoked', grants: granted }), ['read']),
      ).toStrictEqual({ kind: 'denied', reason: 'revoked', missing: ['read'] });
    });
  });

  describe('denialMessage', () => {
    it('tells a pending client where the user grants it', () => {
      const message = denialMessage('Claude Code', ['replay'], 'pending');

      expect(message).toContain('"Claude Code"');
      expect(message).toContain('open "MCP"');
      expect(message).toContain('"Replay"');
    });

    it('names every missing permission', () => {
      const message = denialMessage(
        'Cursor',
        ['edit', 'replay'],
        'not-granted',
      );

      expect(message).toContain('"Edit" and "Replay"');
    });

    it('names the missing permission and says a revocation is the user’s call', () => {
      expect(denialMessage('Cursor', ['read'], 'not-granted')).toContain(
        '"Read"',
      );
      expect(denialMessage('Cursor', ['read'], 'revoked')).toContain('revoked');
    });
  });

  describe('the stored file', () => {
    it('reads back what it writes', () => {
      const clients = [client(), client({ key: 'cursor', name: 'Cursor' })];

      expect(parseClients(JSON.parse(serializeClients(clients)))).toStrictEqual(
        clients,
      );
    });

    it('reads anything that is not the expected file as no client', () => {
      expect(parseClients(null)).toStrictEqual([]);
      expect(parseClients({ version: 2, clients: [client()] })).toStrictEqual(
        [],
      );
      expect(parseClients({ version: 1, clients: 'x' })).toStrictEqual([]);
    });

    it('tells a damaged file from one a newer version wrote', () => {
      const current = serializeClients([client()]);

      expect(readClientsFile(current)).toStrictEqual({
        kind: 'clients',
        clients: [client()],
      });
      expect(readClientsFile('{"version":2,"clients":[]}')).toStrictEqual({
        kind: 'newer',
      });
      for (const text of [
        '{"version":1,"clients":[{',
        'null',
        '{"version":0}',
      ]) {
        expect(readClientsFile(text)).toStrictEqual({ kind: 'damaged' });
      }
    });

    it('drops broken entries and a repeated key, and denies an unknown status', () => {
      const raw = {
        version: 1,
        clients: [
          { key: '', name: 'x' },
          { ...client(), status: 'root', grants: { read: 'yes' } },
          client(),
          7,
        ],
      };

      expect(parseClients(raw)).toStrictEqual([
        {
          ...client(),
          status: 'pending',
          grants: { read: false, replay: false, edit: false },
        },
      ]);
    });
  });
});
