import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import type { EditorField, EditorScreen } from './app-state.ts';
import {
  pauseBefore,
  setFillText,
  setPause,
  setStepUrl,
  type StepDraft,
} from './edit-steps.ts';
import {
  checkFillText,
  checkStepUrl,
  formatSeconds,
  parsePause,
  type Checked,
} from './editor-input.ts';
import { emptyField } from './text-input.ts';

/** What `e` edits on a step: its typed text or its URL, when it has one. */
function valueField(
  event: RecordingEvent,
): { readonly field: EditorField; readonly value: string } | null {
  if (event.kind === 'wait-for-url') return { field: 'url', value: event.url };
  if (event.kind === 'goto') {
    return typeof event.url === 'string'
      ? { field: 'url', value: event.url }
      : null;
  }
  if (event.kind !== 'fill' || typeof event.value !== 'string') return null;
  // A password is never shown, not even to be edited: it is typed anew.
  return { field: 'text', value: event.isSensitive ? '' : event.value };
}

const PAUSE_HINT = 'press p to change its pause.';

// A value bound to an input or a template is not text to retype: flattening
// it here would drop the binding.
function noValueMessage(event: RecordingEvent): string {
  const bound =
    event.kind === 'fill'
      ? event.value
      : event.kind === 'goto'
        ? event.url
        : '';
  if (typeof bound === 'string') {
    return `A ${event.kind} has no text or URL to edit; ${PAUSE_HINT}`;
  }
  const what = event.kind === 'fill' ? 'text' : 'URL';
  const source = bound.kind === 'input' ? 'an input' : 'a template';
  return `This ${what} comes from ${source}; ${PAUSE_HINT}`;
}

function opened(
  screen: EditorScreen,
  field: EditorField,
  value: string,
): EditorScreen {
  return {
    ...screen,
    mode: { kind: 'edit', field, input: emptyField(value) },
    error: null,
    notice: null,
  };
}

/** Opens the field `target` names on the selected step, prefilled. */
export function beginEdit(
  screen: EditorScreen,
  target: 'value' | 'pause',
): EditorScreen {
  const index = screen.cursor.selected;
  const event = screen.draft.events[index];
  if (screen.mode.kind !== 'browse' || event === undefined) return screen;
  if (target === 'pause') {
    const pause = pauseBefore(screen.draft.events, index);
    return opened(screen, 'pause', formatSeconds(pause));
  }
  const value = valueField(event);
  if (value === null) {
    return { ...screen, error: noValueMessage(event), notice: null };
  }
  return opened(screen, value.field, value.value);
}

function mapChecked<T>(
  checked: Checked<T>,
  apply: (value: T) => StepDraft,
): Checked<StepDraft> {
  return checked.isValid
    ? { isValid: true, value: apply(checked.value) }
    : checked;
}

/** True when the selected step is a fill whose value is a secret. */
export function isSensitiveAt(draft: StepDraft, index: number): boolean {
  const event = draft.events[index];
  return event?.kind === 'fill' && event.isSensitive;
}

/**
 * The draft with the open field applied, the reason it is refused, or `null`
 * when no field is open. The same draft comes back for an unchanged value.
 */
export function editedDraft(screen: EditorScreen): Checked<StepDraft> | null {
  const { mode, draft } = screen;
  if (mode.kind !== 'edit') return null;
  const index = screen.cursor.selected;
  const text = mode.input.value;
  switch (mode.field) {
    case 'pause':
      return mapChecked(parsePause(text), (ms) => setPause(draft, index, ms));
    case 'url':
      return mapChecked(checkStepUrl(text), (url) =>
        setStepUrl(draft, index, url),
      );
    case 'text':
      return mapChecked(
        checkFillText(text, isSensitiveAt(draft, index)),
        (value) => setFillText(draft, index, value),
      );
  }
}
