import { EventEmitter } from 'node:events';

import { requestPrelude } from '../../src/script-generation/domain/request-prelude.ts';
import { tabsPrelude } from '../../src/script-generation/domain/tabs-prelude.ts';
import { urlPrelude } from '../../src/script-generation/domain/url-prelude.ts';

export interface RequestLogSettings {
  readonly tabs: { readonly of: (page: object) => number };
  readonly print: (line: string) => void;
  readonly describeStep: () => number | null;
  readonly elapsed: () => number;
}

export interface RequestPreludeModule {
  readonly createTabs: (context: object) => {
    readonly start: () => void;
    readonly of: (page: object) => number;
  };
  readonly createRequestLog: (
    context: object,
    settings: RequestLogSettings,
  ) => { readonly start: () => void };
}

/** Evaluates the request log the way a generated script carries it. */
export function loadRequestPrelude(): RequestPreludeModule {
  const source = [urlPrelude, tabsPrelude, requestPrelude].join('\n');
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    `${source}\nreturn { createTabs, createRequestLog };`,
  ) as () => RequestPreludeModule;
  return factory();
}

export interface FakeRequestOptions {
  readonly url?: string;
  readonly method?: string;
  readonly type?: string;
  readonly errorText?: string | null;
  readonly page?: object | null;
}

/** The part of a Patchright request the log reads. */
export function fakeRequest(options: FakeRequestOptions = {}): object {
  const page = options.page === undefined ? {} : options.page;
  return {
    url: () => options.url ?? 'https://h.test/a.js?token=abc',
    method: () => options.method ?? 'GET',
    resourceType: () => options.type ?? 'script',
    failure: () =>
      options.errorText === undefined || options.errorText === null
        ? null
        : { errorText: options.errorText },
    frame: () => {
      if (page === null)
        throw new Error('Service Worker requests have no frame');
      return { page: () => page };
    },
  };
}

export function fakeResponseOf(status: number, request: object): object {
  return { status: () => status, request: () => request };
}

export function emptyContext(): EventEmitter & { pages: () => object[] } {
  return Object.assign(new EventEmitter(), { pages: () => [] });
}
