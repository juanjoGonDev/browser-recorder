/** Newline-delimited messages in and out: stdio in production. */
export interface LineTransport {
  /** Each line the client sent; ends when the input ends or on `close`. */
  lines(): AsyncIterable<string>;
  /** Writes one line; settles even when the client is gone. */
  send(line: string): Promise<void>;
  /** Stops reading, as if the input had ended. */
  close(): void;
}
