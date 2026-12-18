import { describe, expect, it } from 'vitest';

import { connectSnippets } from '../../../src/mcp-server/domain/connect-snippets.ts';

describe('src/mcp-server/domain/connect-snippets.ts', () => {
  it('builds the Claude Code command from the Node and entry paths', () => {
    const snippets = connectSnippets({
      platform: 'darwin',
      nodePath: '/usr/local/bin/node',
      entryPath: "/Users/o'neil/browser-recorder/dist/main.js",
    });

    expect(snippets.claudeCode).toBe(
      "claude mcp add --scope user browser-recorder -- '/usr/local/bin/node' '/Users/o'\\''neil/browser-recorder/dist/main.js' mcp",
    );
  });

  it('quotes for cmd.exe on Windows', () => {
    const snippets = connectSnippets({
      platform: 'win32',
      nodePath: 'C:\\Program Files\\nodejs\\node.exe',
      entryPath: 'C:\\tools\\browser-recorder\\dist\\main.js',
    });

    expect(snippets.claudeCode).toBe(
      'claude mcp add --scope user browser-recorder -- "C:\\Program Files\\nodejs\\node.exe" "C:\\tools\\browser-recorder\\dist\\main.js" mcp',
    );
  });

  it('gives other clients a JSON entry with the same command', () => {
    const snippets = connectSnippets({
      platform: 'linux',
      nodePath: '/usr/bin/node',
      entryPath: '/opt/br/dist/main.js',
    });

    expect(JSON.parse(snippets.json)).toStrictEqual({
      mcpServers: {
        'browser-recorder': {
          command: '/usr/bin/node',
          args: ['/opt/br/dist/main.js', 'mcp'],
        },
      },
    });
  });
});
