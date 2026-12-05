import { isEnvironmentNameIn } from '../../shared/domain/environment-names.ts';
import { OPENSSL_LEGACY_PROVIDER_FLAG } from '../../shared/domain/client-certificate.ts';
import type { CertificateInspector } from '../application/ports/certificate-inspector.ts';
import {
  parseInspectionResult,
  type InspectionResult,
} from '../domain/inspection-result.ts';
import type { CommandRunner } from './command-runner.ts';
import { INSPECTOR_SOURCE } from './inspector-source.ts';

export interface ChildInspectorDeps {
  readonly runner: CommandRunner;
  /** `process.execPath`: the Node that runs the app also runs the inspector. */
  readonly execPath: string;
  /** The parent environment; the three variables below never reach the child. */
  readonly environment: Readonly<Record<string, string | undefined>>;
  /** Defaults to the legacy provider flag; tests pass `[]` to drop it. */
  readonly nodeArgs?: readonly string[];
}

const INSPECTOR_TIMEOUT_MS = 15_000;
const DROPPED_VARIABLES: ReadonlySet<string> = new Set([
  'NODE_OPTIONS',
  'DEBUG',
  'DEBUG_FILE',
]);
const UNREADABLE: InspectionResult = { kind: 'not-a-certificate' };

function childEnvironment(
  environment: ChildInspectorDeps['environment'],
): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const [name, value] of Object.entries(environment)) {
    if (value !== undefined && !isEnvironmentNameIn(DROPPED_VARIABLES, name)) {
      kept[name] = value;
    }
  }
  return kept;
}

export function createChildCertificateInspector(
  deps: ChildInspectorDeps,
): CertificateInspector {
  const nodeArgs = deps.nodeArgs ?? [OPENSSL_LEGACY_PROVIDER_FLAG];
  return {
    async inspect(pfxBase64, passphrase) {
      const outcome = await deps.runner.run({
        command: deps.execPath,
        args: [...nodeArgs, '-e', INSPECTOR_SOURCE],
        env: childEnvironment(deps.environment),
        stdin: JSON.stringify({ pfx: pfxBase64, passphrase }),
        timeoutMs: INSPECTOR_TIMEOUT_MS,
      });
      if (outcome.kind !== 'exited' || outcome.exitCode !== 0)
        return UNREADABLE;
      return parseInspectionResult(outcome.stdout);
    },
  };
}
