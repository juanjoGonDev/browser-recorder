import { describe, expect, it } from 'vitest';

import { findTool } from '../../../src/mcp-server/domain/tool-catalog.ts';

function includesSessionId(value: unknown): boolean {
  return Array.isArray(value) && (value as unknown[]).includes('sessionId');
}

describe('src/mcp-server/domain/tool-catalog.ts managed replay tools', () => {
  it('lists clone as an Edit operation with metadata-only output', () => {
    const tool = findTool('clone_recording');

    expect(tool).not.toBeNull();
    expect(tool?.permissions).toEqual(['edit']);
    expect(tool?.inputSchema).toMatchObject({
      properties: { recording: { type: 'string' }, name: { type: 'string' } },
      required: ['recording', 'name'],
    });
    expect(tool?.outputSchema).toMatchObject({
      properties: {
        slug: { type: 'string' },
        name: { type: 'string' },
        stepCount: { type: 'integer' },
      },
    });
  });

  it('advertises bounded managed replay defaults and a one-minute minimum', () => {
    const tool = findTool('start_managed_replay');

    expect(tool).not.toBeNull();
    expect(tool?.permissions).toEqual(['replay']);
    expect(tool?.inputSchema).toMatchObject({
      properties: {
        maxRepeatBodies: {
          type: 'integer',
          minimum: 1,
          maximum: 15,
          default: 15,
        },
        minimumIntervalMs: {
          type: 'integer',
          minimum: 60000,
          maximum: 86400000,
          default: 60000,
        },
      },
    });
    expect(tool?.description).toContain('not a guarantee');
  });

  it('requires Replay permission for every session control tool', () => {
    const tools = [
      'get_managed_replay_status',
      'continue_managed_replay',
      'cancel_managed_replay',
    ].map((name) => findTool(name));

    expect(tools.every((tool) => tool?.permissions.includes('replay'))).toBe(
      true,
    );
    expect(
      tools.every((tool) => includesSessionId(tool?.inputSchema['required'])),
    ).toBe(true);
  });
});
