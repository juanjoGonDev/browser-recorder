import { describe, expect, it } from 'vitest';

import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type { EditorScreen } from '../../../src/tui/domain/app-state.ts';
import { isDirty } from '../../../src/tui/domain/reduce-editor.ts';
import {
  clickAt,
  editableWith,
  recordingWith,
} from '../../support/tui-fixtures.ts';

const FROM: InputDeclaration = {
  name: 'from',
  type: 'date',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
};

function openedEditor(inputs?: readonly InputDeclaration[]): EditorScreen {
  const base = editableWith([clickAt(0)]);
  const opened =
    inputs === undefined
      ? base
      : { ...base, recording: { ...recordingWith([clickAt(0)]), inputs } };
  const { screen } = appReducer(initialState(), {
    type: 'editor-opened',
    opened,
  });
  if (screen.kind !== 'editor') throw new Error('not the editor');
  return screen;
}

describe('src/tui/domain/reduce-editor.ts draft inputs', () => {
  it('starts the draft with the declared inputs, none for a plain recording', () => {
    expect(openedEditor([FROM]).draft.inputs).toEqual([FROM]);
    expect(openedEditor().draft.inputs).toEqual([]);
  });

  it('is clean until the inputs array changes', () => {
    const screen = openedEditor([FROM]);
    expect(isDirty(screen)).toBe(false);
    expect(isDirty({ ...screen, draft: { ...screen.draft, inputs: [] } })).toBe(
      true,
    );
  });

  it('keeps a recording without inputs clean on every open', () => {
    expect(isDirty(openedEditor())).toBe(false);
  });
});
