/** Each one is a folder of the web app, with an `index.html` of its own. */
export const PAGES = ["privacy", "parents"] as const;
export type Page = (typeof PAGES)[number];

export const addressOf = (page: Page): string => `${import.meta.env.BASE_URL}${page}/`;
