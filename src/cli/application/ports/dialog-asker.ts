export interface DialogQuestion {
  readonly dialogType: 'alert' | 'confirm' | 'prompt' | 'beforeunload';
  readonly message: string;
  readonly defaultValue: string;
}

export interface DialogAnswer {
  readonly action: 'accept' | 'dismiss';
  readonly promptText: string | null;
}

/** Asks the person at the terminal; only offered when one can answer. */
export interface DialogAsker {
  ask(dialog: DialogQuestion): Promise<DialogAnswer>;
  /** Abandons a pending question so the process can end. */
  close(): void;
}
