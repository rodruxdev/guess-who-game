type Three = readonly [string, string, string];

export interface Table {
  readonly columns: Three;
  /** The first cell says what the row is about. */
  readonly rows: readonly Three[];
}

/** A paragraph, a list with points, or a table. */
export type Block = string | readonly string[] | Table;

export interface PageText {
  readonly title: string;
  /** Under the title, larger. */
  readonly lead: string;
  readonly sections: readonly { readonly title: string; readonly blocks: readonly Block[] }[];
}

export interface Texts {
  readonly draft: string;
  /** Before a date. */
  readonly lastChange: string;
  readonly toGame: string;
  readonly languages: string;
  readonly contact: {
    readonly title: string;
    /** Before the email. */
    readonly write: string;
    readonly nobody: string;
  };
  readonly privacy: PageText;
  readonly parents: PageText;
}
