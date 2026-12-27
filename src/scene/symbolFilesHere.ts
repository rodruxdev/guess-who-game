/** The files on this computer. Only imported while developing, so a build never copies them. */
export default import.meta.glob<string>("./symbol-files/*.{png,svg}", {
  eager: true,
  query: "?url",
  import: "default",
});
