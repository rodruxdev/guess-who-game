/** The links of the files, apart so that tests can leave them out. */
export default import.meta.glob<string>("./symbol-files/*.{png,svg}", {
  eager: true,
  query: "?url",
  import: "default",
});
