import type { EditProblem } from '../../domain/resolve-masked.ts';

/** What differs between two versions, as described rows. */
export interface DiffView {
  readonly lines: readonly string[];
  readonly changed: number;
}

/** A client's proposal, as it sent it. */
export interface EditProposal {
  readonly revision: string;
  readonly events: readonly unknown[];
  readonly inputs: readonly unknown[];
}

export interface EditAuthor {
  /** The MCP client's name, as the history records it. */
  readonly client: string;
  readonly note: string;
}

export type ValidationResult =
  | { readonly kind: 'stale'; readonly revision: string }
  | {
      readonly kind: 'checked';
      readonly isValid: boolean;
      readonly revision: string;
      readonly problems: readonly EditProblem[];
      readonly warnings: readonly string[];
      readonly diff: DiffView;
    };

export type UpdateResult =
  | Extract<ValidationResult, { kind: 'stale' }>
  | {
      readonly kind: 'invalid';
      readonly revision: string;
      readonly problems: readonly EditProblem[];
      readonly warnings: readonly string[];
    }
  | {
      readonly kind: 'updated';
      readonly revision: string;
      readonly warnings: readonly string[];
      readonly diff: DiffView;
    };

export type UndoResult =
  | {
      readonly kind: 'undone';
      readonly revision: string;
      readonly diff: DiffView;
    }
  | {
      readonly kind: 'refused';
      readonly reason: 'nothing-to-undo' | 'changed-since' | 'not-yours';
    };

/**
 * What the edit tools ask of the application. Implemented only in
 * `src/composition/`. Every rejection carries a message that is safe to send
 * to the client: no stored value and no recording content.
 */
export interface RecordingEditor {
  /** Checks a proposal against the recording; writes nothing. */
  validate(slug: string, proposal: EditProposal): Promise<ValidationResult>;
  update(
    slug: string,
    proposal: EditProposal & EditAuthor,
  ): Promise<UpdateResult>;
  /** Puts back the version before `client`'s newest change, if untouched since. */
  undo(slug: string, client: string): Promise<UndoResult>;
}
