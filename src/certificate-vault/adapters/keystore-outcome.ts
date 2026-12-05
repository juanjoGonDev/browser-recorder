import type { KeystoreReason } from '../domain/vault-errors.ts';
import type { CommandOutcome } from './command-runner.ts';

const LOCKED = /interaction is not allowed|locked/iu;
const DENIED = /denied|cancell?ed|not allowed to access/iu;

/** The reason a tool's error text points at; the text itself is never shown. */
export function reasonFromText(stderr: string): KeystoreReason {
  if (LOCKED.test(stderr)) return 'locked';
  if (DENIED.test(stderr)) return 'denied';
  return 'failed';
}

/** The reason for an outcome that is not a normal exit, or `null` when it is. */
export function reasonFromOutcome(
  outcome: CommandOutcome,
): KeystoreReason | null {
  if (outcome.kind === 'missing') return 'tool-missing';
  if (outcome.kind === 'timed-out') return 'timed-out';
  return null;
}

/** The parent environment as the plain strings a child process takes. */
export function plainEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const plain: Record<string, string> = {};
  for (const [name, value] of Object.entries(environment)) {
    if (value !== undefined) plain[name] = value;
  }
  return plain;
}
