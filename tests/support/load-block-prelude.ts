import { EventEmitter } from 'node:events';

import { blockPrelude } from '../../src/script-generation/domain/block-prelude.ts';
import { settlePrelude } from '../../src/script-generation/domain/settle-prelude.ts';
import { tabsPrelude } from '../../src/script-generation/domain/tabs-prelude.ts';
import { urlPrelude } from '../../src/script-generation/domain/url-prelude.ts';

export interface BlockMatch {
  readonly vendor: string;
  readonly supportId: string | null;
}

export interface BlockFields {
  readonly tab: number;
  readonly reason: 'status' | 'signature';
  readonly status: number;
  readonly vendor: string | null;
  readonly supportId: string | null;
  readonly url: string;
}

export interface BlockError extends Error {
  readonly block: BlockFields;
}

export interface Tabs {
  readonly start: () => void;
  readonly of: (page: object) => number;
  readonly nextTab: (timeoutMs: number) => Promise<number | null>;
  readonly list: () => readonly { tab: number; page: object }[];
}

export interface BlockDetection {
  readonly start: () => void;
  readonly idle: () => Promise<void>;
}

export interface DetectionSettings {
  readonly tabs: Tabs;
  readonly print: (line: string) => void;
  readonly fail: (error: Error) => Promise<void>;
  readonly isFailed: () => boolean;
  readonly describeStep: () => number | null;
  readonly elapsed: () => number;
  readonly bodyTimeoutMs?: number;
  readonly statusBodyTimeoutMs?: number;
  readonly popupWaitMs?: number;
}

export interface BlockPreludeModule {
  readonly findBlockSignature: (text: string) => BlockMatch | null;
  readonly createTabs: (context: object) => Tabs;
  readonly createBlockDetection: (
    context: object,
    settings: DetectionSettings,
  ) => BlockDetection;
}

/** Evaluates the block-detection runtime the way a generated script carries it. */
export function loadBlockPrelude(): BlockPreludeModule {
  const source = [urlPrelude, settlePrelude, tabsPrelude, blockPrelude].join(
    '\n',
  );
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    `${source}\nreturn { findBlockSignature, createTabs, createBlockDetection };`,
  ) as () => BlockPreludeModule;
  return factory();
}

export interface FakeResponseOptions {
  readonly url?: string;
  readonly status?: number;
  readonly method?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string | (() => Promise<Buffer>);
  readonly isNavigation?: boolean;
  readonly isMainFrame?: boolean;
  /** A popup's first document is issued before its frame exists. */
  readonly isFrameAvailable?: boolean;
  readonly page?: object;
}

/** The part of a Patchright response the detector reads. */
export function fakeResponse(options: FakeResponseOptions = {}): object {
  const body = options.body ?? '';
  const page = options.page ?? {};
  const frame = {
    parentFrame: () => (options.isMainFrame === false ? {} : null),
    page: () => page,
  };
  return {
    url: () => options.url ?? 'https://h.test/login?token=abc#frag',
    status: () => options.status ?? 200,
    headers: () => options.headers ?? { 'content-type': 'text/html' },
    body:
      typeof body === 'function'
        ? body
        : () => Promise.resolve(Buffer.from(body)),
    request: () => ({
      isNavigationRequest: () => options.isNavigation !== false,
      method: () => options.method ?? 'GET',
      frame: () => {
        if (options.isFrameAvailable === false) {
          throw new Error('Frame for this navigation request is not available');
        }
        return frame;
      },
    }),
  };
}

export function fakeContext(): EventEmitter & { pages: () => object[] } {
  return Object.assign(new EventEmitter(), { pages: () => [] });
}
