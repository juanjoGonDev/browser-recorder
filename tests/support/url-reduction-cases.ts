export interface UrlReductionCase {
  readonly title: string;
  readonly input: string;
  readonly expected: string;
}

/**
 * One table for the parent's reducer and the generated script's, so the two
 * implementations cannot drift apart.
 */
export const URL_REDUCTION_CASES: readonly UrlReductionCase[] = [
  {
    title: 'drops query and fragment',
    input: 'https://shop.test/cart?token=abc#frag',
    expected: 'https://shop.test/cart',
  },
  {
    title: 'drops credentials',
    input: 'https://user:pw@shop.test/cart',
    expected: 'https://shop.test/cart',
  },
  {
    title: 'keeps a non-default port',
    input: 'http://localhost:8080/a/b?x=1',
    expected: 'http://localhost:8080/a/b',
  },
  {
    title: 'gives a bare origin a root path',
    input: 'https://shop.test',
    expected: 'https://shop.test/',
  },
  {
    title: 'keeps about:blank',
    input: 'about:blank',
    expected: 'about:blank',
  },
  {
    title: 'reduces a data url to its protocol',
    input: 'data:text/html,<p>secret</p>',
    expected: 'data:',
  },
  {
    title: 'reduces a blob url to its protocol',
    input: 'blob:https://shop.test/3f2a',
    expected: 'blob:',
  },
  {
    title: 'reduces a file url to its protocol',
    input: 'file:///Users/me/secret.html',
    expected: 'file:',
  },
  {
    title: 'drops text that is not a url',
    input: 'not a url?token=abc',
    expected: '',
  },
];
