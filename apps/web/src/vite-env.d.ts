/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Where people can write to the owner. The build takes it from the terminal, and it can be empty. */
  readonly VITE_CONTACT_EMAIL?: string;
}
