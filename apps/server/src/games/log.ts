/** Receives codes, never what a person wrote or a character. The real one hides the text of an `err`. */
export interface Log {
  error(details: object, message: string): void;
}
