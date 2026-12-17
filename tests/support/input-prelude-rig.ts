import { concurrentClock } from './concurrent-clock.ts';
import { loadInputPrelude, seededRandom } from './load-input-preludes.ts';
import type { Input, InputPlan, Point } from './load-input-preludes.ts';

const { createInput } = loadInputPrelude();

export const START_MS = 5000;
export const CARRY_END_MARGIN_MS = 50;
export const POSITION: Point = { x: 11, y: 6 };
export const DROP_POSITION: Point = { x: 21, y: 9 };
export const LEAD_END_MARGIN_MS = 25;
export const LEAD_LEFTOVER_MAX_MS = 400;
export const FAR_MS = 5000;

interface RigOptions {
  readonly isHuman?: boolean;
  readonly position?: Point | null;
  readonly dropPosition?: Point | null;
  readonly failsOn?: string;
  readonly shouldApproachThrow?: boolean;
  readonly isApproachHanging?: boolean;
  /** How long every lead of a part takes; Infinity never ends. */
  readonly leadCostMs?: number;
  readonly guard?: <T>(promise: Promise<T>) => Promise<T>;
  readonly isFailed?: () => boolean;
}

export interface Subject {
  readonly clock: ReturnType<typeof concurrentClock>;
  readonly stamps: Map<string, number>;
  readonly input: Input;
  readonly log: string[];
  readonly ordinals: string[];
  readonly approachOptions: {
    deadline: number | null;
    canOvershoot: boolean;
  }[];
  readonly carryOptions: { deadline: number | null }[];
  readonly restDeadlines: (number | null)[];
  readonly leadFlags: (boolean | undefined)[];
  readonly calls: object[];
  readonly signals: { isStopped: boolean }[];
  readonly locator: (label: string) => object;
  readonly page: object;
}

export function rig(options: RigOptions = {}): Subject {
  const clock = concurrentClock();
  const stamps = new Map<string, number>();
  const leadCost = (): Promise<void> => {
    const cost = options.leadCostMs;
    if (cost === undefined) return Promise.resolve();
    return cost === Infinity
      ? new Promise<never>(() => undefined)
      : clock.sleep(cost);
  };
  const log: string[] = [];
  const ordinals: string[] = [];
  const approachOptions: { deadline: number | null; canOvershoot: boolean }[] =
    [];
  const carryOptions: { deadline: number | null }[] = [];
  const restDeadlines: (number | null)[] = [];
  const leadFlags: (boolean | undefined)[] = [];
  const calls: object[] = [];
  const signals: { isStopped: boolean }[] = [];
  const failIf = (name: string): Promise<void> =>
    options.failsOn === name
      ? Promise.reject(new Error(`${name} failed`))
      : Promise.resolve();
  const page = {
    mouse: {
      down: () => {
        log.push('down');
        return failIf('down');
      },
      up: () => {
        log.push('up');
        return Promise.resolve();
      },
    },
  };
  const record =
    (name: string) =>
    (...args: object[]): Promise<void> => {
      log.push(name);
      stamps.set(name, clock.now());
      calls.push({ name, args });
      return failIf(name);
    };
  const locator = (label: string) => ({
    label,
    page: () => page,
    click: record(`${label}.click`),
    dblclick: record(`${label}.dblclick`),
    setChecked: record(`${label}.setChecked`),
    selectOption: record(`${label}.selectOption`),
    hover: record(`${label}.hover`),
    dragTo: record(`${label}.dragTo`),
  });
  const pointing = {
    lead: (
      _locator: unknown,
      leadOptions: {
        deadline: number | null;
        canOvershoot: boolean;
        trial: ((o: object) => Promise<void>) | null;
        isPointerMoved?: boolean;
        signal: { isStopped: boolean };
      },
    ) => {
      log.push('approach');
      signals.push(leadOptions.signal);
      leadFlags.push(leadOptions.isPointerMoved);
      const cost = leadCost();
      if (options.isApproachHanging === true) {
        return new Promise<never>(() => undefined);
      }
      if (options.shouldApproachThrow === true) {
        return Promise.reject(new Error('approach failed'));
      }
      approachOptions.push({
        deadline: leadOptions.deadline,
        canOvershoot: leadOptions.canOvershoot,
      });
      return cost.then(() => ({
        position: options.position === undefined ? POSITION : options.position,
      }));
    },
    rest: (_locator: unknown, deadline: number | null) => {
      log.push('rest');
      restDeadlines.push(deadline);
      return Promise.resolve();
    },
    carry: (_locator: unknown, carryOption: { deadline: number | null }) => {
      log.push('carry');
      carryOptions.push({ deadline: carryOption.deadline });
      return Promise.resolve(
        options.dropPosition === undefined
          ? DROP_POSITION
          : options.dropPosition,
      );
    },
  };
  const typing = {
    lead: (
      _locator: unknown,
      leadOptions: {
        deadline: number | null;
        isFocused: boolean;
        arm: () => void;
      },
    ) => {
      log.push(
        `typing.lead:${String(leadOptions.deadline)}:${String(leadOptions.isFocused)}`,
      );
      leadOptions.arm();
      return leadCost();
    },
    finish: (_locator: unknown, value: string) => {
      log.push(`typing.finish:${value}`);
      return Promise.resolve();
    },
  };
  const wheeling = {
    lead: (
      ...call: [unknown, unknown, { deadline: number | null; goal: unknown }]
    ) => {
      const [, , leadOptions] = call;
      log.push(
        `wheel.lead:${String(leadOptions.deadline)}:${JSON.stringify(leadOptions.goal)}`,
      );
      return leadCost();
    },
    finish: (_page: unknown, _chain: unknown, position: unknown) => {
      log.push(`wheel.finish:${JSON.stringify(position)}`);
      return Promise.resolve();
    },
  };
  const input = createInput({
    pointing,
    typing,
    wheeling,
    timing: {
      isHuman: options.isHuman === true,
      inputRandom: (ordinal, purpose) => {
        ordinals.push(`${String(ordinal)}:${purpose}`);
        return seededRandom(ordinal + 1);
      },
      advanceLegacyKeyDraws: (count) => log.push(`legacy:${String(count)}`),
    },
    hovering: {
      hover: (target, position) => {
        log.push(`hovering.hover:${JSON.stringify(position)}`);
        return Promise.resolve();
      },
    },
    settling: { arm: () => log.push('arm') },
    failing: {
      guard: options.guard ?? ((promise) => promise),
      isFailed: options.isFailed ?? (() => false),
    },
    deadlineFor: (offsetMs) => START_MS + offsetMs,
    timeout: clock.sleep,
    now: clock.now,
  });
  return {
    clock,
    stamps,
    input,
    log,
    ordinals,
    approachOptions,
    carryOptions,
    restDeadlines,
    leadFlags,
    calls,
    signals,
    locator,
    page,
  };
}

export async function run(
  plan: InputPlan,
  deadline: number | null = 100,
): Promise<void> {
  plan.setArming(true);
  await plan.lead(deadline);
  await plan.perform();
}
