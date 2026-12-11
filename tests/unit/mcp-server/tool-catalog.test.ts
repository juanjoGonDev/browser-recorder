import { describe, expect, it } from 'vitest';

import {
  TOOLS,
  findTool,
  listedTools,
} from '../../../src/mcp-server/domain/tool-catalog.ts';

describe('src/mcp-server/domain/tool-catalog.ts', () => {
  it('offers the four tools, each behind its permissions', () => {
    expect(TOOLS.map((tool) => [tool.name, tool.permissions])).toStrictEqual([
      ['list_recordings', ['read']],
      ['describe_recording', ['read']],
      ['replay_recording', ['replay']],
      ['get_last_run', ['read']],
    ]);
  });

  it('lists the tools in the protocol shape, telling the model what each needs', () => {
    for (const listed of listedTools()) {
      expect(Object.keys(listed).sort()).toStrictEqual([
        'annotations',
        'description',
        'inputSchema',
        'name',
        'outputSchema',
        'title',
      ]);
      expect(listed.inputSchema.type).toBe('object');
      expect(listed.outputSchema.type).toBe('object');
    }
    const replay = listedTools().find(
      (tool) => tool.name === 'replay_recording',
    );
    expect(replay?.description).toContain('"Replay" permission');
    // Each client starts its own server: the limit is not global.
    expect(replay?.description).toContain(
      'One replay runs at a time per server process',
    );
  });

  it('marks the reading tools read-only and the replay as acting on the web', () => {
    const annotations = Object.fromEntries(
      listedTools().map((tool) => [tool.name, tool.annotations]),
    );

    expect(annotations['list_recordings']).toMatchObject({
      readOnlyHint: true,
    });
    expect(annotations['replay_recording']).toMatchObject({
      readOnlyHint: false,
      openWorldHint: true,
    });
  });

  it('finds a tool by name only', () => {
    expect(findTool('get_last_run')?.permissions).toStrictEqual(['read']);
    expect(findTool('delete_everything')).toBeNull();
    expect(findTool(42)).toBeNull();
  });
});
