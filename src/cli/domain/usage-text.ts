import {
  DEFAULT_HUMAN_DELAY,
  MAX_DELAY_MS,
} from '../../shared/domain/replay-timing.ts';

const DEFAULT_RANGE = `${String(DEFAULT_HUMAN_DELAY.minMs)}-${String(DEFAULT_HUMAN_DELAY.maxMs)}`;

/** The help text; it is also printed after a usage error. */
export function usageText(): string {
  return [
    'Usage:',
    '  browser-recorder                      open the interactive recorder',
    '  browser-recorder replay <name|slug>   replay one saved recording',
    '  browser-recorder mcp                  serve MCP clients over stdio',
    '  browser-recorder serve --publish <slug>   local HTTP API to run recordings',
    '',
    'Options for replay:',
    '  -r, --random              human-like pauses between steps',
    `  -d, --delay <min-max>     pause range in ms (default ${DEFAULT_RANGE}, max ${String(MAX_DELAY_MS)}); implies --random`,
    '      --headless            run without a visible browser window',
    '      --json                one result envelope on stdout, the rest on stderr',
    '      --input <name>=<value>   value of one input; repeat for more',
    '      --input-file <path|->    inputs as one JSON object; - reads stdin',
    '                                (use it for a sensitive input)',
    '',
    'Options for serve:',
    '      --publish <slug>      a recording clients may run; repeat for more',
    '      --host <host>         address to listen on (default 127.0.0.1)',
    '      --port <port>         port to listen on (default 3030)',
    '      The bearer token comes from BROWSER_RECORDER_SERVER_TOKEN or the file',
    '      named by BROWSER_RECORDER_SERVER_TOKEN_FILE.',
    '',
    'General options:',
    '  -h, --help                show this help',
    '  -v, --version             show the version',
    '',
    'Exit codes:',
    '  0    the replay succeeded',
    '  1    the replay failed or could not start',
    '  2    usage error, recording not found or ambiguous, invalid input',
    '  3    nothing to act on: no candidate matched or a loop was exhausted',
    '  4    the replay succeeded and an assertion is false',
    '  130  interrupted (Ctrl+C); 143 on SIGTERM',
    '',
  ].join('\n');
}
