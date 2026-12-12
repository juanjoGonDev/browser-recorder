import { describe, expect, it } from 'vitest';

import {
  dialogHeadline,
  parseDialogChoice,
} from '../../../src/cli/domain/dialog-question.ts';

describe('src/cli/domain/dialog-question.ts', () => {
  it('names the dialog type and shows its text', () => {
    expect(
      dialogHeadline({
        dialogType: 'confirm',
        message: 'Delete it?',
        defaultValue: '',
      }),
    ).toBe('The page opened a confirm dialog: "Delete it?"');
  });

  it('removes terminal control sequences from the page text', () => {
    const headline = dialogHeadline({
      dialogType: 'alert',
      message: 'Hi\u001b[2J\u0007',
      defaultValue: '',
    });
    expect(headline).not.toContain('\u001b');
    expect(headline).not.toContain('\u0007');
    expect(headline).toContain('Hi');
  });

  it.each([
    ['a', 'accept'],
    ['Accept', 'accept'],
    [' y ', 'accept'],
    ['d', 'dismiss'],
    ['DISMISS', 'dismiss'],
    ['n', 'dismiss'],
  ])('reads %j as %s', (text, action) => {
    expect(parseDialogChoice(text)).toBe(action);
  });

  it.each([[''], ['maybe'], ['ad']])('refuses %j', (text) => {
    expect(parseDialogChoice(text)).toBeNull();
  });
});
