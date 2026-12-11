import { urlPrelude } from '../../src/script-generation/domain/url-prelude.ts';

/** Evaluates the URL reduction the way a generated script carries it. */
export function loadUrlPrelude(): (url: string) => string {
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(`${urlPrelude}\nreturn reduceUrl;`) as () => (
    url: string,
  ) => string;
  return factory();
}
