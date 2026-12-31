import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

/* ---- Borders between packages and folders, explained in docs/architecture.md ---- */

const TESTING = ["**/*.test.{ts,tsx}", "**/testing.{ts,tsx}", "**/testing/**"];
/** Tests may also use the testing helpers of another folder, and nothing else from inside it. */
const HELPERS = "([^./]+/)*testing(/[^/]+)?";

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
 * `allowed` is all that the files of a folder may import from outside it with a path. Paths are
 * compared as they are written, so each level inside the folder needs its own "../".
 * `others` receives what only tests may import.
 */
const border = (folder, allowed, message, others) =>
  [1, 2, 3].flatMap((level) => {
    const files = `${folder}/${"*/".repeat(level - 1)}*.{ts,tsx}`;
    const only = (...helpers) =>
      restrict([
        { regex: `^${"\\.\\./".repeat(level)}(?!(${[...allowed, ...helpers].join("|")})$)`, message },
        ...others(helpers),
      ]);
    return [
      { files: [files], rules: only() },
      { files: TESTING.map((testing) => [files, testing]), rules: only(HELPERS) },
    ];
  });

/** These also run on a server. */
const NO_SCREEN = {
  regex: "^(react|react-dom|react-i18next|i18next|three|@react-three)(/|$)",
  message: "Move what needs React, three.js or translated texts to app, i18n or scene of the web app.",
};
const BROWSER_ONLY = [
  ...Object.keys(globals.browser).filter((name) => !(name in globals["shared-node-browser"])),
  "localStorage",
  "navigator",
  "sessionStorage",
];
const NO_BROWSER = {
  "no-restricted-globals": [
    "error",
    {
      globals: BROWSER_ONLY.map((name) => ({
        name,
        message: "Receive it as a parameter, or move the code that needs a browser to app or scene.",
      })),
      checkGlobalObject: true,
    },
  ],
};

/* packages/core */

const CORE_FOLDERS = ["shared", "game", "characters", "rival", "protocol"];
const CORE_RULES = [
  {
    regex: "^@whox-that/|^\\..*/apps/",
    message: "The core doesn't know the apps. It imports its own folders with a path, such as '../game'.",
  },
  NO_SCREEN,
];
const coreBorder = (folder, allowed, message) =>
  border(`packages/core/src/${folder}`, allowed, message, () => CORE_RULES);

/* apps/web */

/** Another folder by its name, or one of the light entries, which don't bring the game along. */
const ENTRIES = ["[^./][^/]*", "scene/light", "i18n/light", "app/pages"];
const USE_ENTRIES =
  "Import the folder itself, such as '../session' or '@whox-that/core/game', and export what you need from its index (or from scene/light or i18n/light).";

/** The rival plays on the server. Only tests can import its helpers. */
const WEB_CORE_FOLDERS = CORE_FOLDERS.filter((folder) => folder !== "rival");

const SCENE_GROUPS = ["flat", "engine", "paint", "symbols"];
const USE_LATER_GROUP =
  "Import only '../types' or a later group (flat, engine, paint, symbols): move the code to the later one, or pass it from app.";

const fromCore = (folders, message) => [
  { regex: `^@whox-that/(?!core/(${folders.join("|")})$)`, message },
  { regex: "^\\..*/packages/", message: "Import the core by its name, such as '@whox-that/core/game'." },
  { regex: "^\\..*/(web|server)(/|$)", message: "The web app and the server only share the core: move the code there." },
];
const ONLY_IN_SESSION = {
  regex: "^socket\\.io-client(/|$)",
  message: "Only session knows Socket.IO: export what you need from its index.",
};
const webBorder = (folder, allowed, coreFolders, message, others = [ONLY_IN_SESSION]) =>
  border(`apps/web/src/${folder}`, allowed, message, (helpers) => [
    ...fromCore([...coreFolders, ...helpers], message),
    ...others,
  ]);

/* apps/server */

const USE_INDEX =
  "Import the folder itself, such as '../data' or '@whox-that/core/game', and export what you need from its index.";
const SERVER_ENTRIES = ["[^./][^/]*"];
const ONLY_IN_DATA = {
  regex: "^(@?redis|drizzle-orm|@libsql)(/|$)",
  message: "Only data knows Redis and SQLite: export what you need from its index.",
};
const ONLY_IN_SOCKETS = {
  regex: "^socket\\.io(/|$)",
  message: "Only sockets knows Socket.IO: export what you need from its index.",
};
const ONLY_IN_AI = { regex: "^openai(/|$)", message: "Only ai knows OpenAI: export what you need from its index." };
const PLAYERS_MESSAGE = "Only players knows Better Auth and sends emails: export what you need from its index.";
const ONLY_IN_PLAYERS = { regex: "^(better-auth|@better-auth|nodemailer)(/|$)", message: PLAYERS_MESSAGE };
/** The data gives it the database through this adapter. */
const ONLY_THE_ADAPTER = {
  regex: "^(better-auth(?!/adapters/drizzle$)|@better-auth|nodemailer)(/|$)",
  message: PLAYERS_MESSAGE,
};
const ONLY_IN_MONITORING = {
  regex: "^@opentelemetry/",
  message: "Only monitoring knows OpenTelemetry: measure from main.ts, or export what you need from its index.",
};
/** Each library belongs to one folder of the server. */
const LIBRARIES = [ONLY_IN_DATA, ONLY_IN_SOCKETS, ONLY_IN_AI, ONLY_IN_PLAYERS, ONLY_IN_MONITORING];
const librariesBut = (own) => LIBRARIES.filter((library) => library !== own);
const RECORDS_ALONE =
  "The records only import the core, zod and node: modules. Describe what you need in an interface, and pass it from main.ts.";
const GAMES_ALONE =
  "The games only import '../records', the core and node: modules. Describe what you need in an interface, and pass it from main.ts.";
const ROOMS_ALONE =
  "The rooms only import '../games', '../records', the core and node: modules. Describe what you need in an interface, and pass it from main.ts.";
const PLAY_ALONE =
  "The terminal client only imports the core and libraries, because it knows the server only by its messages.";
const READ_IN_CONFIG = "Read the environment in config.ts, and receive the value as a parameter.";
const serverBorder = (folder, others, allowed = SERVER_ENTRIES) =>
  border(`apps/server/${folder}`, allowed, USE_INDEX, (helpers) => [
    ...fromCore([...CORE_FOLDERS, ...helpers], USE_INDEX),
    ...others,
  ]);
/** For the folders that know neither the network nor the database. */
const aloneBorder = (folder, allowed, message, libraries = []) =>
  border(`apps/server/src/${folder}`, allowed, message, (helpers) => {
    const names = helpers.length > 0 ? [...libraries, "vitest"] : libraries;
    return [
      { regex: `^(?!\\.|node:|@whox-that/core/${names.map((name) => `|${name}$`).join("")})`, message },
      ...fromCore([...CORE_FOLDERS, ...helpers], USE_INDEX),
    ];
  });

const borders = [
  { files: ["packages/core/**/*.{ts,tsx}"], rules: { ...restrict(CORE_RULES), ...NO_BROWSER } },
  coreBorder("shared", [], "Move code that needs another folder out of shared, into the folder that uses it."),
  coreBorder("game", ["shared"], "The rules only import '../shared': pass them the value from who uses them."),
  coreBorder("characters", ["shared"], "The characters only import '../shared': do the rest where they are used."),
  coreBorder(
    "rival",
    ["game", "characters", "shared"],
    "The rival only imports '../game', '../characters' and '../shared': do the rest where it is used.",
  ),
  coreBorder(
    "protocol",
    ["game", "characters", "shared"],
    "The messages only import '../game', '../characters' and '../shared': do the rest where they are used.",
  ),

  {
    files: ["apps/web/**/*.{ts,tsx}"],
    rules: restrict([...fromCore(WEB_CORE_FOLDERS, USE_ENTRIES), ONLY_IN_SESSION]),
  },
  {
    files: ["apps/web/src/*.{ts,tsx}"],
    rules: restrict([
      { regex: `^\\./(?!(${ENTRIES.join("|")})$)`, message: USE_ENTRIES },
      ...fromCore(WEB_CORE_FOLDERS, USE_ENTRIES),
      ONLY_IN_SESSION,
    ]),
  },
  webBorder("app", ENTRIES, WEB_CORE_FOLDERS, USE_ENTRIES),
  webBorder("i18n", [], ["shared"], "The texts only import '@whox-that/core/shared': pass them values from app."),
  webBorder("scene", [], [], "The scene knows no other folder: pass what it needs from app, in its props."),
  SCENE_GROUPS.map((group, index) =>
    border(
      `apps/web/src/scene/${group}`,
      ["types", "scene\\.css", ...SCENE_GROUPS.slice(index + 1).map((later) => `${later}/[^/]+`)],
      USE_LATER_GROUP,
      () => [...fromCore([], USE_LATER_GROUP), ONLY_IN_SESSION],
    ),
  ),
  webBorder("session", [], WEB_CORE_FOLDERS, "The session only imports the core: do the rest in app.", [NO_SCREEN]),
  { files: ["apps/web/src/session/**/*.{ts,tsx}"], rules: NO_BROWSER },

  { files: ["apps/server/**/*.ts"], languageOptions: { globals: globals.node } },
  { files: ["apps/server/**/*.ts"], rules: restrict([...fromCore(CORE_FOLDERS, USE_INDEX), ...LIBRARIES]) },
  {
    files: ["apps/server/src/*.ts"],
    rules: restrict([
      { regex: `^\\./(?!(${SERVER_ENTRIES.join("|")})$)`, message: USE_INDEX },
      ...fromCore(CORE_FOLDERS, USE_INDEX),
      ...LIBRARIES,
    ]),
  },
  serverBorder("src/*", LIBRARIES),
  serverBorder("src/data", [ONLY_IN_SOCKETS, ONLY_IN_AI, ONLY_THE_ADAPTER, ONLY_IN_MONITORING]),
  serverBorder("src/sockets", librariesBut(ONLY_IN_SOCKETS)),
  serverBorder("src/ai", librariesBut(ONLY_IN_AI)),
  serverBorder("src/monitoring", librariesBut(ONLY_IN_MONITORING)),
  serverBorder("src/players", librariesBut(ONLY_IN_PLAYERS)),
  aloneBorder("records", [], RECORDS_ALONE, ["zod"]),
  aloneBorder("games", ["records"], GAMES_ALONE),
  aloneBorder("rooms", ["games", "records"], ROOMS_ALONE),
  // Of the server, the evals only know the AI.
  serverBorder("evals", LIBRARIES, ["src/ai"]),
  // `npm run reports`, which only reads what is saved.
  serverBorder("reports", LIBRARIES, ["src/data", "src/records", "src/config"]),
  border("apps/server/play", [], PLAY_ALONE, (helpers) => [
    ...fromCore([...CORE_FOLDERS, ...helpers], USE_INDEX),
    ...LIBRARIES,
  ]),
  {
    files: ["apps/server/src/**/*.ts"],
    ignores: ["apps/server/src/{main,config}.ts"],
    rules: {
      "no-restricted-properties": ["error", { object: "process", property: "env", message: READ_IN_CONFIG }],
    },
  },
].flat(Infinity);

export default defineConfig([
  globalIgnores(["**/dist", "coverage", "design", "**/playwright-report", "**/test-results"]),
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
