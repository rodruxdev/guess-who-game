/** `avatarAdapter.ts` of the core asks the first one for the links of the pictures, and they are in the second one. */
const PICTURE_LINKS = "https://last-airbender-api.fly.dev";
const PICTURES = "https://vignette.wikia.nocookie.net";

/**
 * All that a page may load, by kind. The browser refuses anything else, so a text that somebody managed to put in the
 * page couldn't run, or send what it knows to another site.
 */
const POLICY = {
  "default-src": "'none'",
  "script-src": "'self'",
  "style-src": "'self'",
  "font-src": "'self'",
  "img-src": `'self' ${PICTURES}`,
  // The requests and the socket.
  "connect-src": `'self' ${PICTURE_LINKS}`,
  "base-uri": "'none'",
  // The game has forms, but no form sends the browser to another page.
  "form-action": "'none'",
};

/**
 * Writes the policy at the start of each page, so it doesn't depend on who serves the files. Only in the build: while
 * somebody develops, Vite needs scripts inside of the page.
 */
export const pagePolicy = () => ({
  name: "page-policy",
  apply: "build" as const,
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: {
        "http-equiv": "Content-Security-Policy",
        content: Object.entries(POLICY)
          .map((rule) => rule.join(" "))
          .join("; "),
      },
      injectTo: "head-prepend" as const,
    },
  ],
});
