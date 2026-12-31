import type { ToBrowser, ToServer } from "@whox-that/core/protocol";

/** Only the code: a text could hold what a person wrote or the name of a character. */
export interface ErrorReport {
  readonly code:
    | "cards_not_loaded"
    /** All or some of them. The cards show names instead. */
    | "pictures_not_loaded"
    /** The server sent something that this page can't read, so they have different versions. */
    | "message_not_read"
    /** The server refused something that this page should never send. */
    | "invalid_request"
    | "not_watching"
    /** The screens stopped working. */
    | "app_crashed";
  /** Only with `message_not_read`: its name, or the name of the message that it replies to. */
  readonly message?: keyof ToBrowser | keyof ToServer;
}
