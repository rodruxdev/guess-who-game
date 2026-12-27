/**
 * Whether the game shows the symbol files of this computer, so their author must be named.
 * Always false in a build, which leaves the files out.
 */
export const usesSymbolFiles: boolean =
  import.meta.env.DEV && import.meta.env.MODE !== "test"
    ? Object.keys((await import("./symbolFilesHere")).default).length > 0
    : false;

export const SYMBOL_AUTHOR = { name: "JorMxDos", url: "https://www.deviantart.com/jormxdos" };
