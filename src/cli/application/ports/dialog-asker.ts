import type {
  DialogAnswer,
  DialogQuestion,
} from '../../../shared/domain/recording-event.ts';

export interface DialogAsker {
  ask(dialog: DialogQuestion): Promise<DialogAnswer | null>;
  close(): void;
}
