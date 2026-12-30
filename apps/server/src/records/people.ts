const START = "account:";

/** The id of a person with an account. The one of a guest is a hash, which never has a colon, so they can't be mixed up. */
export const personOfAccount = (accountId: string): string => `${START}${accountId}`;

/** The account of a person by their id. Null for a guest. */
export const accountOf = (personId: string): string | null =>
  personId.startsWith(START) ? personId.slice(START.length) : null;
