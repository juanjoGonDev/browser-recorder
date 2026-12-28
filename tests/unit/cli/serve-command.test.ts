import { describe, expect, it } from 'vitest';

import { tokenizeArgv } from '../../../src/cli/adapters/tokenize-argv.ts';
import { interpretArguments } from '../../../src/cli/domain/interpret-arguments.ts';
import { usageText } from '../../../src/cli/domain/usage-text.ts';

const command = (...argv: string[]) => interpretArguments(tokenizeArgv(argv));

describe('src/cli/domain/interpret-arguments.ts serve', () => {
  it('serves the published recordings on loopback by default', () => {
    expect(command('serve', '--publish', 'a', '--publish', 'b')).toStrictEqual({
      kind: 'serve',
      host: '127.0.0.1',
      port: 3030,
      publish: ['a', 'b'],
    });
    expect(
      command('serve', '--publish', 'a', '--host', '0.0.0.0', '--port', '0'),
    ).toMatchObject({ host: '0.0.0.0', port: 0 });
  });

  it.each([
    [['serve']],
    [['serve', '--publish', 'a', '--port', 'x']],
    [['serve', '--publish', 'a', '--port', '70000']],
    [['serve', '--publish', 'a', '--headless']],
    [['serve', 'extra', '--publish', 'a']],
    [['replay', 'a', '--publish', 'a']],
    [['mcp', '--port', '1']],
  ])('refuses %j', (argv) => {
    expect(command(...argv).kind).toBe('usage-error');
  });

  it('documents serve and where the token comes from', () => {
    expect(usageText()).toContain('serve --publish');
    expect(usageText()).toContain('BROWSER_RECORDER_SERVER_TOKEN');
  });
});
