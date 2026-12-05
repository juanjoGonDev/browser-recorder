import type {
  CommandOutcome,
  CommandRequest,
  CommandRunner,
} from '../../src/certificate-vault/adapters/command-runner.ts';

export type RunnerAnswer =
  CommandOutcome | ((request: CommandRequest) => CommandOutcome);

export interface FakeCommandRunner extends CommandRunner {
  readonly requests: readonly CommandRequest[];
}

/** Answers calls in order; an exhausted script answers `missing`. */
export function createFakeCommandRunner(
  answers: readonly RunnerAnswer[],
): FakeCommandRunner {
  const requests: CommandRequest[] = [];
  const queue = [...answers];
  return {
    requests,
    run(request) {
      requests.push(request);
      const answer = queue.shift();
      if (answer === undefined) return Promise.resolve({ kind: 'missing' });
      return Promise.resolve(
        typeof answer === 'function' ? answer(request) : answer,
      );
    },
  };
}

export const exited = (
  stdout: string,
  exitCode = 0,
  stderr = '',
): CommandOutcome => ({ kind: 'exited', exitCode, stdout, stderr });
