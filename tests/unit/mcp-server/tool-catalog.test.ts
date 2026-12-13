import { describe, expect, it } from 'vitest';

import {
  TOOLS,
  findTool,
  listedTools,
} from '../../../src/mcp-server/domain/tool-catalog.ts';

describe('src/mcp-server/domain/tool-catalog.ts', () => {
  it('offers the tools, each behind its permissions', () => {
    expect(TOOLS.map((tool) => [tool.name, tool.permissions])).toStrictEqual([
      ['list_recordings', ['read']],
      ['describe_recording', ['read']],
      ['replay_recording', ['replay']],
      ['get_last_run', ['read']],
      ['get_recording', ['edit']],
      ['inspect_page', ['edit', 'replay']],
      ['get_editing_guide', ['read']],
      ['validate_recording', ['edit']],
      ['update_recording', ['edit']],
      ['undo_last_change', ['edit']],
      ['clone_recording', ['edit']],
      ['start_managed_replay', ['replay']],
      ['get_managed_replay_status', ['replay']],
      ['continue_managed_replay', ['replay']],
      ['cancel_managed_replay', ['replay']],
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

  it('takes the inputs of a replay and reports them with the steps and the not-found codes', () => {
    const replay = listedTools().find(
      (tool) => tool.name === 'replay_recording',
    );
    const result = replay?.outputSchema as unknown as {
      properties: Record<string, unknown>;
      required: string[];
    };

    expect(replay?.inputSchema.properties).toHaveProperty('inputs');
    expect(replay?.description).toContain('inputs');
    expect(Object.keys(result.properties)).toEqual(
      expect.arrayContaining(['inputs', 'steps', 'skippedSteps']),
    );
    expect(result.required).toEqual(
      expect.arrayContaining(['inputs', 'steps', 'skippedSteps']),
    );
    expect(JSON.stringify(result)).toContain('"none-found","exhausted"');
  });

  it('declares the workflow fields of a description', () => {
    const describe = listedTools().find(
      (tool) => tool.name === 'describe_recording',
    );

    expect(describe?.outputSchema.properties).toMatchObject({
      schemaVersion: expect.anything() as unknown,
      inputs: expect.anything() as unknown,
      inputSchema: expect.anything() as unknown,
    });
    expect(describe?.description).toContain('Step numbers count from 0');
  });

  it('declares the full step tree of a recording view, with shared definitions', () => {
    const view = listedTools().find((tool) => tool.name === 'get_recording');
    const schema = view?.outputSchema as unknown as {
      properties: { events: { items: unknown }; revision: unknown };
      $defs: Record<string, unknown>;
    };

    expect(schema.properties.events.items).toStrictEqual({
      $ref: '#/$defs/Step',
    });
    expect(Object.keys(schema.$defs)).toEqual(
      expect.arrayContaining(['Step', 'Predicate', 'Target', 'Masked']),
    );
    expect(view?.annotations).toMatchObject({ readOnlyHint: true });
    expect(view?.description).toContain('"Edit" permission');
  });

  it('marks the inspection as a run that changes things and asks for both grants', () => {
    const inspection = listedTools().find(
      (tool) => tool.name === 'inspect_page',
    );

    expect(inspection?.annotations).toStrictEqual({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    });
    expect(inspection?.inputSchema).toMatchObject({
      required: ['recording', 'stopBefore'],
      additionalProperties: false,
    });
    expect(Object.keys(inspection?.inputSchema.properties ?? {})).toStrictEqual(
      ['recording', 'stopBefore', 'inputs', 'timing', 'scope'],
    );
    expect(inspection?.description).toContain('"Edit" and "Replay"');
  });

  it('marks the guide as reading only and tells where it applies', () => {
    const guide = listedTools().find(
      (tool) => tool.name === 'get_editing_guide',
    );

    expect(guide?.annotations).toMatchObject({ readOnlyHint: true });
    expect(guide?.inputSchema.properties).toStrictEqual({});
    expect(guide?.description).toContain('"Read" permission');
  });

  it('finds a tool by name only', () => {
    expect(findTool('get_last_run')?.permissions).toStrictEqual(['read']);
    expect(findTool('delete_everything')).toBeNull();
    expect(findTool(42)).toBeNull();
  });

  it('describes the three edit tools: schemas, annotations and the permission they need', () => {
    const edit = Object.fromEntries(
      listedTools()
        .filter((tool) =>
          [
            'validate_recording',
            'update_recording',
            'undo_last_change',
          ].includes(tool.name),
        )
        .map((tool) => [tool.name, tool]),
    );

    expect(edit['validate_recording'].annotations).toMatchObject({
      readOnlyHint: true,
    });
    expect(edit['update_recording'].annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
    });
    expect(edit['undo_last_change'].annotations).toMatchObject({
      destructiveHint: true,
    });
    for (const tool of Object.values(edit)) {
      expect(tool.description).toContain('"Edit" permission');
    }
    const input = edit['update_recording'].inputSchema as unknown as {
      properties: Record<string, unknown>;
      required: string[];
      $defs: Record<string, unknown>;
    };
    expect(Object.keys(input.properties)).toStrictEqual([
      'recording',
      'revision',
      'events',
      'inputs',
      'note',
    ]);
    expect(input.required).toStrictEqual([
      'recording',
      'revision',
      'events',
      'inputs',
    ]);
    expect(input.$defs).toHaveProperty('Masked');
    expect(input.$defs).toHaveProperty('Step');
  });

  it('declares the result of a validation and of an update', () => {
    const outputs = Object.fromEntries(
      listedTools().map((tool) => [tool.name, tool.outputSchema]),
    ) as unknown as Record<string, { required: string[] }>;

    expect(outputs['validate_recording'].required).toStrictEqual([
      'isValid',
      'revision',
      'problems',
      'warnings',
      'diff',
    ]);
    expect(outputs['update_recording'].required).toStrictEqual([
      'revision',
      'warnings',
      'diff',
    ]);
    expect(outputs['undo_last_change'].required).toStrictEqual([
      'revision',
      'diff',
    ]);
  });
});
