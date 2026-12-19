/** One row of a form: typed text, a choice cycled with the arrows, or a secret. */
export interface FieldSpec {
  readonly id: string;
  readonly label: string;
  readonly kind: 'text' | 'choice' | 'secret';
  /** What a choice cycles through. */
  readonly options?: readonly string[];
  /** A muted line of facts beside the value, such as the default. */
  readonly hint?: string;
}

/** Every value as text, and where the focus and the caret are. */
export interface ValuesForm {
  readonly values: Readonly<Record<string, string>>;
  readonly focus: number;
  readonly caret: number;
}

/** The rows a form shows for its current values; some depend on a choice. */
export type RowsOf = (values: ValuesForm['values']) => readonly FieldSpec[];
