import {
  readServerToken,
  TOKEN_ENV,
  TOKEN_FILE_ENV,
  MIN_TOKEN_LENGTH,
} from '../automation-server/adapters/env-token-source.ts';
import {
  isSameSecret,
  startHttpServer,
} from '../automation-server/adapters/node-http-server.ts';
import {
  createRequestHandler,
  type RequestHandler,
} from '../automation-server/application/handle-request.ts';
import { allowedHosts } from '../automation-server/domain/http-contract.ts';
import type { PublishedRuns } from '../automation-server/application/ports/published-runs.ts';
import type { CommandOutput } from '../cli/application/ports/command-output.ts';
import type { InterruptSignals } from '../cli/application/ports/interrupt-signals.ts';
import type { ServeCommand } from '../cli/domain/interpret-serve.ts';

const MAX_BODY_BYTES = 65_536;
const LIMITS = {
  requestsPerMinute: 60,
  waitMs: 10_000,
  maxWaiting: 2,
  runMs: 600_000,
};
const LOOPBACK_NAMES = ['127.0.0.1', 'localhost', '[::1]'];
const NO_TOKEN = `serve needs a token of at least ${String(MIN_TOKEN_LENGTH)} characters in ${TOKEN_ENV}, or a file named by ${TOKEN_FILE_ENV}.\n`;

export interface ServeDeps {
  /** The token is removed from it, so no replay inherits it. */
  readonly env: Record<string, string | undefined>;
  readonly output: CommandOutput;
  readonly signals: InterruptSignals;
  readonly runs: PublishedRuns;
}

function urlHost(host: string): string {
  return host.includes(':') ? `[${host}]` : host;
}

async function publishRefusal(
  runs: PublishedRuns,
  slugs: readonly string[],
): Promise<string | null> {
  for (const slug of slugs) {
    if ((await runs.describe(slug)) === null) {
      return `Cannot publish "${slug}": there is no recording of that name that can be served.\n`;
    }
  }
  return null;
}

/** Serves until a signal; then cancels what runs and returns the exit code. */
export async function serveAutomation(
  command: ServeCommand,
  { env, output, signals, runs }: ServeDeps,
): Promise<number> {
  const token = readServerToken(env);
  Reflect.deleteProperty(env, TOKEN_ENV);
  const refusal =
    token === null ? NO_TOKEN : await publishRefusal(runs, command.publish);
  if (token === null || refusal !== null) {
    output.err(refusal ?? NO_TOKEN);
    return 1;
  }
  let handler: RequestHandler | null = null;
  const server = await startHttpServer(
    (request) => (handler as RequestHandler)(request),
    { host: command.host, port: command.port, maxBodyBytes: MAX_BODY_BYTES },
  );
  const names = new Set([urlHost(command.host), ...LOOPBACK_NAMES]);
  handler = createRequestHandler({
    runs,
    token,
    hosts: allowedHosts([...names], server.port),
    clock: { now: () => Date.now() },
    isSameSecret,
    limits: LIMITS,
  });
  let stop: () => void = () => undefined;
  const stopped = new Promise<void>((resolve) => (stop = resolve));
  const stopListening = signals.listen(() => {
    stop();
  });
  output.out(
    `Listening on http://${urlHost(command.host)}:${String(server.port)}\n`,
  );
  await output.flush();
  await stopped;
  stopListening();
  await server.close();
  return 0;
}
