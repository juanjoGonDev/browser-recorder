import type { McpSession } from './mcp-session.ts';
import type { LineTransport } from './ports/line-transport.ts';

/**
 * Serves one client until its input ends. Each line is answered as soon as
 * it is ready, so `ping` is answered during a replay. When the input ends the
 * session aborts what still runs, and this settles only once those calls
 * have, which for a replay means its profile copy was deleted.
 */
export async function serveMcp(
  transport: LineTransport,
  session: McpSession,
): Promise<void> {
  const running = new Set<Promise<void>>();
  for await (const line of transport.lines()) {
    const work = session
      .handle(line)
      .then((reply) => (reply === null ? undefined : transport.send(reply)))
      // A client that went away cannot be told anything more.
      .catch(() => undefined);
    running.add(work);
    void work.then(() => running.delete(work));
  }
  session.close();
  await Promise.all(running);
}
