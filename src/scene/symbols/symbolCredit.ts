import filesHere from "./symbolFilesHere";

/** Whether the game shows symbol files, so their author must be named. */
export const usesSymbolFiles: boolean =
  import.meta.env.MODE !== "test" && Object.keys(filesHere).length > 0;

export const SYMBOL_AUTHOR = { name: "JorMxDos", url: "https://www.deviantart.com/jormxdos" };
