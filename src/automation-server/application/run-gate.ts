import type { HttpResponse } from '../domain/http-contract.ts';
import { errorResponse } from '../domain/http-contract.ts';

export interface GateLimits {
  readonly waitMs: number;
  readonly maxWaiting: number;
}

/** One run at a time; a few may wait their turn for a bounded while. */
export function createRunGate({ waitMs, maxWaiting }: GateLimits) {
  let isRunning = false;
  const waiting: (() => void)[] = [];

  function turn(): Promise<boolean> {
    return new Promise((resolve) => {
      const take = (): void => {
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        waiting.splice(waiting.indexOf(take), 1);
        resolve(false);
      }, waitMs);
      waiting.push(take);
    });
  }

  return async (work: () => Promise<HttpResponse>): Promise<HttpResponse> => {
    if (isRunning) {
      if (waiting.length >= maxWaiting) {
        return errorResponse(429, 'Too many runs are waiting.');
      }
      if (!(await turn())) return errorResponse(409, 'A run is in progress.');
    }
    isRunning = true;
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next === undefined) isRunning = false;
      else next();
    }
  };
}
