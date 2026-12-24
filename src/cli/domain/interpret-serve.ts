export interface ServeCommand {
  readonly host: string;
  readonly port: number;
  readonly publish: readonly string[];
}

export interface ServeFlags {
  readonly host: string | null;
  readonly port: string | null;
  readonly publish: readonly string[];
}

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 3030;
const MAX_PORT = 65_535;
const PORT = /^\d{1,5}$/u;

export function interpretServeFlags(
  flags: ServeFlags,
): ServeCommand | { readonly error: string } {
  const port = flags.port ?? String(DEFAULT_PORT);
  if (!PORT.test(port) || Number(port) > MAX_PORT) {
    return { error: `--port: 0 to ${String(MAX_PORT)}.` };
  }
  if (flags.publish.length === 0) {
    return { error: 'serve needs at least one --publish <slug>.' };
  }
  return {
    host: flags.host ?? DEFAULT_HOST,
    port: Number(port),
    publish: flags.publish,
  };
}
