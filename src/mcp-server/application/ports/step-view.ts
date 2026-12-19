/** A step as a result shows it: what it acts on, never what it types. */
export interface StepView {
  readonly index: number;
  readonly kind: string;
  readonly target: string;
}
