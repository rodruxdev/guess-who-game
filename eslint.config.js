import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

/* ---- Borders between the folders of src, explained in docs/architecture.md ---- */

const TESTING = ["**/*.test.{ts,tsx}", "**/testing.{ts,tsx}", "**/testing/**"];
/** Tests may also use the testing helpers of another folder, and nothing else from inside it. */
const HELPERS = "([^./]+/)?testing(/[^/]+)?";

const restrict = (patterns) => ({
  "no-restricted-imports": ["error", { patterns }],
  // The rule above doesn't look at import("...").
  "no-restricted-syntax": [
    "error",
    ...patterns.map(({ regex, message }) => ({
      selector: `ImportExpression[source.value=/${regex.replaceAll("/", "\\/")}/]`,
      message,
    })),
  ],
});

/**
 * `allowed` is all that the files of a folder may import from outside it. Paths are
 * compared as they are written, so each level inside the folder needs its own "../".
 */
const border = (folder, allowed, message, others = []) =>
  [1, 2, 3].flatMap((level) => {
    const files = `src/${folder}/${"*/".repeat(level - 1)}*.{ts,tsx}`;
    const only = (paths) =>
      restrict([
        { regex: `^${"\\.\\./".repeat(level)}(?!(${paths.join("|")})$)`, message },
        ...others,
      ]);
    return [
      { files: [files], rules: only(allowed) },
      { files: TESTING.map((testing) => [files, testing]), rules: only([...allowed, HELPERS]) },
    ];
  });

/** Another folder by its name, or the light entry of the scene. */
const ENTRIES = ["[^./][^/]*", "scene/light"];
const USE_ENTRIES =
  "Import the folder itself, such as '../game', and export what you need from its index (or from scene/light).";

const SCENE_GROUPS = ["flat", "engine", "paint", "symbols"];

/** These folders can also run on a server. */
const CORE = ["shared", "game", "characters", "rival", "session"];
const NO_SCREEN = {
  regex: "^(react|react-dom|react-i18next|i18next|three|@react-three)(/|$)",
  message: "Move what needs React, three.js or translated texts to app, i18n or scene.",
};
const BROWSER_ONLY = [
  ...Object.keys(globals.browser).filter((name) => !(name in globals["shared-node-browser"])),
  "localStorage",
  "navigator",
  "sessionStorage",
];
const noBrowser = (except) => ({
  "no-restricted-globals": [
    "error",
    {
      globals: BROWSER_ONLY.filter((name) => name !== except).map((name) => ({
        name,
        message: "Receive it as a parameter, or move the code that needs a browser to app or scene.",
      })),
      checkGlobalObject: true,
    },
  ],
});

const borders = [
  { files: ["src/*.{ts,tsx}"], rules: restrict([{ regex: `^\\./(?!(${ENTRIES.join("|")})$)`, message: USE_ENTRIES }]) },
  border("app", ENTRIES, USE_ENTRIES),
  border("i18n", ["shared"], "The texts only import '../shared': pass them values from app."),
  border("scene", [], "The scene knows no other folder: pass what it needs from app, in its props."),
  SCENE_GROUPS.map((group, index) =>
    border(
      `scene/${group}`,
      ["types", "scene\\.css", ...SCENE_GROUPS.slice(index + 1).map((later) => `${later}/[^/]+`)],
      "Import only '../types' or a later group (flat, engine, paint, symbols): move the code to the later one, or pass it from app.",
    ),
  ),
  border("shared", [], "Move code that needs another folder out of shared, into the folder that uses it.", [NO_SCREEN]),
  border("game", ["shared"], "The rules only import '../shared': pass them the value from session or app.", [NO_SCREEN]),
  border("characters", ["shared"], "The characters only import '../shared': do the rest in session or app.", [NO_SCREEN]),
  border(
    "rival",
    ["game", "characters", "shared"],
    "The rival only imports '../game', '../characters' and '../shared': do the rest in session.",
    [NO_SCREEN],
  ),
  border(
    "session",
    ["game", "characters", "rival", "shared"],
    "The session only imports '../game', '../characters', '../rival' and '../shared': do the rest in app.",
    [NO_SCREEN],
  ),
  { files: CORE.map((folder) => `src/${folder}/**/*.{ts,tsx}`), rules: noBrowser() },
  // The default place of the saves.
  { files: ["src/session/savedGame.ts"], rules: noBrowser("localStorage") },
].flat(Infinity);

export default defineConfig([
  globalIgnores(["dist", "coverage", "design", "playwright-report", "test-results"]),
  {
    linterOptions: { reportUnusedDisableDirectives: "error" },
  },
  {
    files: ["*.config.js", "scripts/*.js"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommendedTypeChecked,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite(),
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  ...borders,
]);
