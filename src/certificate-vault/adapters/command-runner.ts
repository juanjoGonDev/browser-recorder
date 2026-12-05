import { spawn, type ChildProcess } from 'node:child_process';

export interface CommandRequest {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly stdin?: string;
  readonly timeoutMs: number;
}

export type CommandOutcome =
  | {
      readonly kind: 'exited';
      readonly exitCode: number;
      readonly stdout: string;
      readonly stderr: string;
    }
  | { readonly kind: 'missing' }
  | { readonly kind: 'timed-out' };

export interface CommandRunner {
  run(request: CommandRequest): Promise<CommandOutcome>;
}

const OUTPUT_CAP_BYTES = 65_536;
const KILLED_EXIT_CODE = -1;

/** Collects at most the cap, then drains and drops the rest. */
function capture(stream: NodeJS.ReadableStream | null): () => string {
  const chunks: Buffer[] = [];
  let size = 0;
  stream?.on('data', (chunk: Buffer) => {
    const room = OUTPUT_CAP_BYTES - size;
    if (room <= 0) return;
    const kept = chunk.subarray(0, room);
    chunks.push(kept);
    size += kept.length;
  });
  return () => Buffer.concat(chunks).toString('utf8');
}

function feedStdin(child: ChildProcess, stdin: string | undefined): void {
  // The child may exit before reading everything: EPIPE is not a failure.
  child.stdin?.on('error', () => undefined);
  child.stdin?.end(stdin ?? '');
}

function runOnce(request: CommandRequest): Promise<CommandOutcome> {
  return new Promise((resolve) => {
    const child = spawn(request.command, [...request.args], {
      shell: false,
      windowsHide: true,
      env: { ...request.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const stdout = capture(child.stdout);
    const stderr = capture(child.stderr);
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve({ kind: 'timed-out' });
    }, request.timeoutMs);
    child.on('error', () => {
      clearTimeout(timer);
      resolve({ kind: 'missing' });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        kind: 'exited',
        exitCode: code ?? KILLED_EXIT_CODE,
        stdout: stdout(),
        stderr: stderr(),
      });
    });
    feedStdin(child, request.stdin);
  });
}

/** The one place the vault starts processes: no shell, explicit env, capped output. */
export function createCommandRunner(): CommandRunner {
  return { run: runOnce };
}
