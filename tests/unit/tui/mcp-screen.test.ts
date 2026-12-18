import { describe, expect, it } from 'vitest';

import type { McpMode, McpScreen } from '../../../src/tui/domain/app-state.ts';
import type { McpActivityView } from '../../../src/tui/domain/app-views.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import { renderMcpScreen } from '../../../src/tui/render/screens/mcp-screen.ts';
import { plainContext } from '../../support/render-context.ts';
import { mcpClient, mcpView } from '../../support/tui-fixtures.ts';

function activity(index: number): McpActivityView {
  return {
    at: `2026-12-09T10:00:${String(index).padStart(2, '0')}.000Z`,
    client: 'claude-code',
    tool: 'list_recordings',
    outcome: index % 2 === 0 ? 'ok' : 'denied',
    summary: `${String(index)} recordings`,
  };
}

function mcp(overrides: Partial<McpScreen> = {}): McpScreen {
  return {
    kind: 'mcp',
    view: mcpView({
      clients: [
        mcpClient('claude-code', {
          status: 'allowed',
          grants: { read: true, replay: false, edit: false },
        }),
        mcpClient('cursor'),
      ],
      activity: [activity(1), activity(2)],
    }),
    selected: 0,
    mode: 'browse',
    error: null,
    isLoading: false,
    ...overrides,
  };
}

function body(screen: McpScreen, height = 21): string {
  return renderMcpScreen(screen, plainContext({ height })).body.join('\n');
}

describe('src/tui/render/screens/mcp-screen.ts', () => {
  it('lists each client with its status and grants, marking the selected one', () => {
    const lines = body(mcp()).split('\n');

    const selected = lines.find((line) => line.includes('claude-code ')) ?? '';
    expect(selected).toMatch(
      /❯ claude-code\s+allowed\s+read on\s+replay off\s+edit off/u,
    );
    expect(lines.some((line) => /^ {4}cursor\s+pending/u.test(line))).toBe(
      true,
    );
  });

  it('shows the recent activity with its outcome and summary', () => {
    const text = body(mcp());

    expect(text).toMatch(
      /10:00:02\s+claude-code\s+list_recordings\s+ok\s+2 recordings/u,
    );
    expect(text).toContain('denied');
  });

  it('keeps the newest activity when there is no room for all of it', () => {
    const many = mcp({
      view: mcpView({
        clients: [mcpClient('a')],
        activity: Array.from({ length: 40 }, (_, index) => activity(index)),
      }),
    });

    const text = body(many, 14);

    expect(text).toContain('39 recordings');
    expect(text).not.toContain(' 1 recordings');
    expect(text.split('\n').length).toBeLessThanOrEqual(14);
  });

  it('says when no client connected yet and how to connect one', () => {
    const empty = mcp({ view: mcpView() });

    expect(body(empty)).toContain('No MCP client has connected yet');
    expect(body(empty)).toContain('press c');
    expect(body({ ...empty, isLoading: true })).toContain('Loading');
  });

  it('asks before forgetting the selected client', () => {
    const text = body(mcp({ mode: 'confirm-forget', selected: 1 }));

    expect(text).toContain('Forget "cursor"?');
    const view = renderMcpScreen(
      mcp({ mode: 'confirm-forget' }),
      plainContext(),
    );
    expect(view.hints.map((hint) => hint.key)).toEqual(['y', 'n']);
  });

  it('warns what edit reveals before turning it on', () => {
    const text = body(mcp({ mode: 'confirm-edit' })).replace(/\s+/gu, ' ');

    expect(text).toContain('Turn on Edit for "claude-code"?');
    expect(text).toContain('typed text');
    expect(text).toContain('passwords and sensitive inputs stay hidden');
    expect(text).toContain('y/n');
    const view = renderMcpScreen(mcp({ mode: 'confirm-edit' }), plainContext());
    expect(view.hints.map((hint) => hint.key)).toEqual(['y', 'n']);
  });

  it('fits a client row and the key hints in an 80 column terminal', () => {
    const full = mcp({
      view: mcpView({
        clients: [
          mcpClient('a-client-with-a-very-long-name', {
            status: 'allowed',
            grants: { read: true, replay: true, edit: true },
            lastSeenAt: '2026-12-09T10:00:00.000Z',
          }),
        ],
      }),
    });

    const view = renderMcpScreen(full, plainContext());

    expect(view.body.every((line) => cellWidth(line) <= 76)).toBe(true);
    expect(body(full)).toContain('edit on');
    expect(body(full)).toContain('seen 12-09 10:00');
    const hints = view.hints.map((hint) => `${hint.key} ${hint.label}`);
    expect(cellWidth(` ${hints.join('  ')}`)).toBeLessThanOrEqual(80);
    expect(hints).toContain('e edit');
    expect(hints).toContain('h changes');
  });

  it('shows the connect command and JSON without cutting them', () => {
    const long = mcpView({
      connect: {
        claudeCode: `claude mcp add --scope user browser-recorder -- '/opt/${'n'.repeat(90)}/node' '/app/dist/main.js' mcp`,
        json: '{\n  "mcpServers": {}\n}',
      },
    });

    const lines = renderMcpScreen(
      mcp({ mode: 'connect', view: long }),
      plainContext(),
    ).body;

    expect(lines.join('')).toContain('n'.repeat(60));
    expect(lines.join('\n')).toContain('"mcpServers": {}');
    expect(lines.every((line) => cellWidth(line) <= 76)).toBe(true);
  });

  it('shows an error and keeps every line inside the frame', () => {
    const modes: McpMode[] = [
      'browse',
      'confirm-forget',
      'confirm-edit',
      'connect',
    ];
    for (const mode of modes) {
      const view = renderMcpScreen(
        mcp({ mode, error: 'The grants file could not be written.' }),
        plainContext({ width: 50 }),
      );
      expect(view.body.every((line) => cellWidth(line) <= 50)).toBe(true);
    }
    expect(
      body(mcp({ error: 'The grants file could not be written.' })),
    ).toContain('could not be written');
  });
});
