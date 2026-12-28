/** Only the links of the files. They are part of the code, so nothing has to load before the app starts. */
export default import.meta.glob<string>("./symbol-files/*.{png,svg}", {
  eager: true,
  query: "?url",
  import: "default",
});
