import type { CommandOutput } from '../cli/application/ports/command-output.ts';
import type { InterruptSignals } from '../cli/application/ports/interrupt-signals.ts';
import type { ServeCommand } from '../cli/domain/interpret-serve.ts';
import { serveAutomation } from './automation-server-wiring.ts';
import {
  createProductionRecorderTools,
  type ProductionOptions,
} from './create-production-services.ts';
import { createPublishedRuns } from './published-runs.ts';

export async function serveProductionAutomation(
  command: ServeCommand,
  options: ProductionOptions,
  io: {
    readonly output: CommandOutput;
    readonly signals: InterruptSignals;
  },
): Promise<number> {
  const { tools, load, today } = createProductionRecorderTools(options);
  const { publish } = command;
  const runs = createPublishedRuns({ tools, load, publish, today });
  try {
    return await serveAutomation(command, { ...io, env: process.env, runs });
  } finally {
    await tools.dispose();
  }
}
