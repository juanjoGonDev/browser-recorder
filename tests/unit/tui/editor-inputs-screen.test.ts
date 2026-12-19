import { describe, expect, it } from 'vitest';

import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import type { EditorChange } from '../../../src/tui/domain/app-action.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { renderEditorScreen } from '../../../src/tui/render/screens/editor-screen.ts';
import { plainContext } from '../../support/render-context.ts';
import { clickAt, editableWith } from '../../support/tui-fixtures.ts';

const FROM: InputDeclaration = {
  name: 'from',
  type: 'date',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
};

function stateWith(
  inputs: readonly InputDeclaration[],
  ...changes: EditorChange[]
): AppState {
  const base = editableWith([clickAt(0)]);
  const opened = {
    ...base,
    recording: { ...base.recording, ...(inputs.length > 0 ? { inputs } : {}) },
  };
  return [
    { type: 'editor-opened', opened } as const,
    ...changes.map((change) => ({ type: 'editor', change }) as const),
  ].reduce<AppState>(appReducer, initialState());
}

function view(state: AppState) {
  if (state.screen.kind !== 'editor') throw new Error('not the editor');
  return renderEditorScreen(state.screen, plainContext());
}

const OPEN: EditorChange = { kind: 'open-inputs' };
const ADD: EditorChange = { kind: 'panel', action: 'add' };

describe('src/tui/render/screens/editor-form-lines.ts', () => {
  it('lists the inputs of the draft with the selected one marked', () => {
    const { body, hints } = view(stateWith([FROM], OPEN));
    expect(body.join('\n')).toContain('❯ from  date  default +1');
    expect(hints.map((hint) => hint.label)).toEqual([
      'select',
      'add',
      'edit',
      'del',
      'back',
    ]);
  });

  it('says how to add the first input when there is none', () => {
    expect(view(stateWith([], OPEN)).body.join('\n')).toContain(
      'No inputs: press a to add one.',
    );
  });

  it('shows the fields of the input form and the reason a field was refused', () => {
    const open = view(stateWith([], OPEN, ADD)).body.join('\n');
    expect(open).toContain('Name');
    expect(open).toContain('Type');
    const refused = view(stateWith([], OPEN, ADD, { kind: 'apply-edit' }));
    expect(refused.body.join('\n')).toContain('Name: ');
    expect(refused.hints.map((hint) => hint.label)).toEqual([
      'field',
      'change',
      'apply',
      'cancel',
    ]);
  });

  it('shows the binding form of a fill with its rows', () => {
    const base = editableWith([
      {
        kind: 'fill',
        offsetMs: 0,
        pageId: 'page1',
        target: {
          locator: { kind: 'label', text: 'Date' },
          nth: null,
          framePath: [],
          description: 'Date',
        },
        value: '15/01/2027',
        isSensitive: false,
      },
    ]);
    const opened = {
      ...base,
      recording: { ...base.recording, inputs: [FROM] },
    };
    const state = [
      { type: 'editor-opened', opened } as const,
      { type: 'editor', change: { kind: 'begin-bind' } } as const,
    ].reduce<AppState>(appReducer, initialState());
    expect(view(state).body.join('\n')).toContain('Source: ‹ literal ›');
  });
});
