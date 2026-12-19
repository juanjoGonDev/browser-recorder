import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { RunInputsScreen } from '../../domain/app-state.ts';
import { runInputRows } from '../../domain/reduce-run-inputs.ts';
import { fitBody } from '../fit-body.ts';
import type { RenderContext, ScreenView } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import {
  formErrorBlocks,
  rowsFor,
  valuesFormBlocks,
} from '../values-form-lines.ts';

const HINTS: readonly KeyHint[] = [
  { key: '↑↓', label: 'field' },
  { key: '←→', label: 'change' },
  { key: 'enter', label: 'run' },
  { key: 'esc', label: 'back' },
];

export function renderRunInputsScreen(
  screen: RunInputsScreen,
  context: RenderContext,
): ScreenView {
  const rows = rowsFor(runInputRows(screen.inputs, screen.today), screen.form);
  const labelled = rows.map((row, at) => {
    const input = screen.inputs[at];
    return input === undefined
      ? row
      : { ...row, label: `${row.label} (${input.type})` };
  });
  const blocks = [
    ...valuesFormBlocks({ rows: labelled, form: screen.form, context }),
    ...formErrorBlocks(screen.error, context),
  ];
  return {
    title: `Replay · ${sanitize(screen.name)}`,
    body: fitBody(blocks, context.height),
    hints: HINTS,
  };
}
