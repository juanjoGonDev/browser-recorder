/** Where this installation runs from; the TUI shows commands built from it. */
export interface ConnectPaths {
  /** `process.platform`: decides how paths are quoted. */
  readonly platform: string;
  /** The Node binary that runs the server. */
  readonly nodePath: string;
  /** This package's `dist/main.js`. */
  readonly entryPath: string;
}

export interface ConnectSnippets {
  /** One line for Claude Code. */
  readonly claudeCode: string;
  /** The `mcpServers` entry most other clients read. */
  readonly json: string;
}

const SERVER_NAME = 'browser-recorder';
const COMMAND = 'mcp';
const JSON_INDENT = 2;

/** POSIX shells: single quotes, with any single quote spliced in. */
function posixQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/** cmd.exe and PowerShell: double quotes, which a Windows path cannot hold. */
function windowsQuote(value: string): string {
  return `"${value.replaceAll('"', '')}"`;
}

export function connectSnippets(paths: ConnectPaths): ConnectSnippets {
  const quote = paths.platform === 'win32' ? windowsQuote : posixQuote;
  const command = [quote(paths.nodePath), quote(paths.entryPath), COMMAND];
  const entry = { command: paths.nodePath, args: [paths.entryPath, COMMAND] };
  return {
    claudeCode: `claude mcp add --scope user ${SERVER_NAME} -- ${command.join(' ')}`,
    json: JSON.stringify(
      { mcpServers: { [SERVER_NAME]: entry } },
      null,
      JSON_INDENT,
    ),
  };
}
