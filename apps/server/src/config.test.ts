import { describe, expect, it } from "vitest";
import { readConfig } from "./config";

const REPORTS_KEY = Buffer.alloc(32, "k").toString("base64");
/** The ones without a default. */
const REQUIRED = { DATABASE_URL: "file:test.db", REPORTS_KEY };

const ENDPOINT_MESSAGE = "OTEL_EXPORTER_OTLP_ENDPOINT must be an address, such as https://otlp.example/otlp.";
const HEADERS_MESSAGE = "OTEL_EXPORTER_OTLP_HEADERS must be headers, such as Authorization=Basic%20abc.";

function messageFor(environment: Record<string, string>) {
  try {
    readConfig({ ...REQUIRED, ...environment });
  } catch (error) {
    return (error as Error).message;
  }
}

describe("readConfig", () => {
  it("only needs the database and the key of the reports", () => {
    expect(readConfig(REQUIRED)).toEqual({
      port: 3000,
      host: "127.0.0.1",
      redisUrl: "redis://127.0.0.1:6379",
      logLevel: "info",
      databaseUrl: "file:test.db",
      reportsKey: Buffer.alloc(32, "k"),
      openAiKey: null,
      openAiUrl: "https://api.openai.com/v1",
      aiDailyUsd: 0.16,
      proxies: 0,
      publicUrl: "http://localhost:3000",
      google: null,
      github: null,
      email: null,
      monitoring: null,
    });
    expect(() => readConfig({})).toThrow(
      "DATABASE_URL must be an address, such as file:whox-that.db or libsql://database.example.\n" +
        "REPORTS_KEY must be 32 random bytes in base64, such as the ones of `openssl rand -base64 32`.",
    );
  });

  it("takes the values of the variables and ignores the others", () => {
    const environment = {
      PORT: "8081",
      HOST: "0.0.0.0",
      REDIS_URL: "rediss://user:password@redis.example:6380/1",
      LOG_LEVEL: "warn",
      DATABASE_URL: "libsql://database.example?authToken=secret",
      REPORTS_KEY,
      OPENAI_API_KEY: "sk-secret",
      OPENAI_BASE_URL: "http://127.0.0.1:4000/v1",
      AI_DAILY_USD: "1.5",
      PROXIES: "2",
      PUBLIC_URL: "https://game.example/",
      GOOGLE_CLIENT_ID: "google-id",
      GOOGLE_CLIENT_SECRET: "google-secret",
      GITHUB_CLIENT_ID: "github-id",
      GITHUB_CLIENT_SECRET: "github-secret",
      EMAIL_URL: "smtps://user%40game.example:secret@smtp.example",
      EMAIL_FROM: "The game <game@example.com>",
      OTEL_EXPORTER_OTLP_ENDPOINT: "https://otlp.example/otlp",
      OTEL_EXPORTER_OTLP_HEADERS: "Authorization=Basic%20c2VjcmV0==, X-Other=1",
      HOME: "/home/someone",
    };

    expect(readConfig(environment)).toEqual({
      port: 8081,
      host: "0.0.0.0",
      redisUrl: "rediss://user:password@redis.example:6380/1",
      logLevel: "warn",
      databaseUrl: "libsql://database.example?authToken=secret",
      reportsKey: Buffer.alloc(32, "k"),
      openAiKey: "sk-secret",
      openAiUrl: "http://127.0.0.1:4000/v1",
      aiDailyUsd: 1.5,
      proxies: 2,
      publicUrl: "https://game.example",
      google: { clientId: "google-id", clientSecret: "google-secret" },
      github: { clientId: "github-id", clientSecret: "github-secret" },
      email: { url: "smtps://user%40game.example:secret@smtp.example", from: "The game <game@example.com>" },
      monitoring: {
        endpoint: "https://otlp.example/otlp",
        headers: { Authorization: "Basic c2VjcmV0==", "X-Other": "1" },
      },
    });
  });

  it("refuses the key for development in a server on the internet", () => {
    const REPORTS_KEY = Buffer.from("not-secret-only-for-development!").toString("base64");
    expect(messageFor({ REPORTS_KEY, PUBLIC_URL: "http://localhost:3000" })).toBeUndefined();
    expect(messageFor({ REPORTS_KEY, PUBLIC_URL: "https://game.example" })).toMatch(/^REPORTS_KEY must be a new one/);
  });

  it("refuses the key for development in production, unless PUBLIC_URL is this computer", () => {
    const REPORTS_KEY = Buffer.from("not-secret-only-for-development!").toString("base64");
    const message =
      "REPORTS_KEY must be a new one on the internet, because everybody can read the one for development. " +
      "On your computer, write PUBLIC_URL, such as http://localhost:3000.";
    const inProduction = { REPORTS_KEY, NODE_ENV: "production" };
    expect(messageFor(inProduction)).toBe(message);
    // As compose.yaml and other tools give one that isn't there.
    expect(messageFor({ ...inProduction, PUBLIC_URL: " " })).toBe(message);
    expect(messageFor({ ...inProduction, PUBLIC_URL: "https://game.example" })).toBe(message);
    for (const PUBLIC_URL of ["http://localhost:3000", "http://127.0.0.1:3000"]) {
      expect(messageFor({ ...inProduction, PUBLIC_URL })).toBeUndefined();
    }

    expect(messageFor({ NODE_ENV: "production" })).toBeUndefined();
    expect(messageFor({ REPORTS_KEY })).toBeUndefined();
    expect(messageFor({ REPORTS_KEY, NODE_ENV: "development" })).toBeUndefined();
    // A wrong address has its own message.
    expect(messageFor({ ...inProduction, PUBLIC_URL: "secret" })).toMatch(/^PUBLIC_URL [^\n]*$/);
  });

  it("doesn't send the secret of the monitoring without encryption", () => {
    const address = { OTEL_EXPORTER_OTLP_ENDPOINT: "http://otlp.example" };
    expect(messageFor(address)).toBeUndefined();
    expect(messageFor({ ...address, OTEL_EXPORTER_OTLP_HEADERS: "Authorization=secret" })).toBe(
      "OTEL_EXPORTER_OTLP_ENDPOINT must start with https:, because the headers are a secret.",
    );
    // It never leaves this computer.
    const here = { OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:4318", OTEL_EXPORTER_OTLP_HEADERS: "Authorization=secret" };
    expect(messageFor(here)).toBeUndefined();
  });

  it("takes an empty key of OpenAI as none", () => {
    for (const key of ["", " "]) expect(readConfig({ ...REQUIRED, OPENAI_API_KEY: key }).openAiKey).toBeNull();
  });

  it("takes the empty variables of the accounts as none, with the address of its own port", () => {
    const names = ["PUBLIC_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "EMAIL_URL", "EMAIL_FROM"];
    const empty = Object.fromEntries(names.map((name) => [name, ""]));

    expect(readConfig({ ...REQUIRED, ...empty, PORT: "8081" })).toMatchObject({
      publicUrl: "http://localhost:8081",
      google: null,
      email: null,
    });
  });

  it.each([
    ["GOOGLE_CLIENT_ID", "secret", "GOOGLE_CLIENT_SECRET"],
    ["GITHUB_CLIENT_SECRET", "secret", "GITHUB_CLIENT_ID"],
    ["EMAIL_URL", "smtp://127.0.0.1:2525", "EMAIL_FROM"],
    ["EMAIL_FROM", "game@example.com", "EMAIL_URL"],
  ])("needs the other one with %s", (name, value, missing) => {
    expect(messageFor({ [name]: value })).toBe(`${missing} must be there too, because ${name} is there.`);
  });

  it.each(["secret", "http://secret.example", "https://secret.example/game", "https://user:secret@game.example", "ftp://localhost"])(
    "refuses the public address %s without repeating it",
    (address) => {
      expect(messageFor({ PUBLIC_URL: address })).toBe(
        "PUBLIC_URL must be an address without a path, such as https://game.example.",
      );
    },
  );

  it.each(["secret", "smtp://user:secret@smtp.example", "smtps:", "smtps://secret%zz@smtp.example", "https://smtp.example/secret"])(
    "refuses the email server %s without repeating it",
    (address) => {
      expect(messageFor({ EMAIL_URL: address, EMAIL_FROM: "game@example.com" })).toBe(
        "EMAIL_URL must be an address, such as smtps://user:password@smtp.example.",
      );
    },
  );

  it.each(["secret", "The game", "game@example.com\r\nBcc: secret@example.com", "<secret>"])("refuses the sender %j", (sender) => {
    expect(messageFor({ EMAIL_URL: "smtps://smtp.example", EMAIL_FROM: sender })).toBe(
      "EMAIL_FROM must be an email address, such as game@example.com.",
    );
  });

  it("has no monitoring without an address, also when both are empty", () => {
    const both = { OTEL_EXPORTER_OTLP_ENDPOINT: "", OTEL_EXPORTER_OTLP_HEADERS: "" };
    expect(readConfig({ ...REQUIRED, ...both }).monitoring).toBeNull();
    expect(readConfig({ ...REQUIRED, OTEL_EXPORTER_OTLP_HEADERS: "A=1" }).monitoring).toBeNull();
    const monitoring = { endpoint: "http://127.0.0.1:4318", headers: {} };
    expect(readConfig({ ...REQUIRED, ...both, OTEL_EXPORTER_OTLP_ENDPOINT: monitoring.endpoint })).toMatchObject({ monitoring });
  });

  it.each(["file:/data/whox-that.db", "file:///data/whox%20that.db", "https://database.example?authToken=secret"])(
    "accepts the database %s",
    (address) => {
      expect(readConfig({ ...REQUIRED, DATABASE_URL: address }).databaseUrl).toBe(address);
    },
  );

  it.each([
    ["PORT", "secret", "PORT must be a number from 1 to 65535."],
    ["PORT", "0", "PORT must be a number from 1 to 65535."],
    ["PORT", "65536", "PORT must be a number from 1 to 65535."],
    ["PORT", "", "PORT must be a number from 1 to 65535."],
    ["HOST", "", "HOST must be an address, such as 127.0.0.1."],
    ["REDIS_URL", "secret", "REDIS_URL must be an address, such as redis://127.0.0.1:6379."],
    ["REDIS_URL", "https://user:secret@redis.example", "REDIS_URL must be an address, such as redis://127.0.0.1:6379."],
    ["REDIS_URL", "redis:", "REDIS_URL must be an address, such as redis://127.0.0.1:6379."],
    ["REDIS_URL", "redis://:secret%zz@redis.example", "REDIS_URL must be an address, such as redis://127.0.0.1:6379."],
    ["REDIS_URL", "redis://secret%zz@redis.example", "REDIS_URL must be an address, such as redis://127.0.0.1:6379."],
    ["REDIS_URL", "redis://redis.example/secret", "REDIS_URL must be an address, such as redis://127.0.0.1:6379."],
    [
      "LOG_LEVEL",
      "secret",
      "LOG_LEVEL must be one of these: fatal, error, warn, info, debug, trace, silent.",
    ],
    ...["", "secret", "http://secret.example/v1", "https://user:secret@openai.example/v1", "file:///secret"].map(
      (address) => ["OPENAI_BASE_URL", address, "OPENAI_BASE_URL must be an address, such as https://api.openai.com/v1."],
    ),
    ...["", "secret", "-1", "0,16", "1e3", "$1"].map(
      (amount) => ["AI_DAILY_USD", amount, "AI_DAILY_USD must be an amount of dollars, such as 0.16."],
    ),
    ["PROXIES", "", "PROXIES must be a number from 0 to 9."],
    ["PROXIES", "-1", "PROXIES must be a number from 0 to 9."],
    ["PROXIES", "10", "PROXIES must be a number from 0 to 9."],
    ["PROXIES", "secret", "PROXIES must be a number from 0 to 9."],
    ["OTEL_EXPORTER_OTLP_ENDPOINT", "secret", ENDPOINT_MESSAGE],
    ["OTEL_EXPORTER_OTLP_ENDPOINT", "ftp://secret.example", ENDPOINT_MESSAGE],
    ["OTEL_EXPORTER_OTLP_ENDPOINT", "https://otlp.example/otlp?secret", ENDPOINT_MESSAGE],
    ["OTEL_EXPORTER_OTLP_HEADERS", "secret", HEADERS_MESSAGE],
    ["OTEL_EXPORTER_OTLP_HEADERS", "=secret", HEADERS_MESSAGE],
    ["OTEL_EXPORTER_OTLP_HEADERS", "Authorization=", HEADERS_MESSAGE],
    ["OTEL_EXPORTER_OTLP_HEADERS", "Authorization=secret%zz", HEADERS_MESSAGE],
    ["OTEL_EXPORTER_OTLP_HEADERS", "Authorization=secret%0A", HEADERS_MESSAGE],
    ["OTEL_EXPORTER_OTLP_HEADERS", "se cret=1", HEADERS_MESSAGE],
  ] as [string, string, string][])("names %s when it is %j, and never its value", (name, value, message) => {
    expect(messageFor({ [name]: value })).toBe(message);
  });

  it.each([
    "",
    "secret",
    "file:",
    "file:/secret/",
    // Here "secret" would be another computer.
    "file://secret/whox-that.db",
    "file:whox-that.db?mode=secret",
    "file:%zz.db",
    "http://secret.example",
    "https://user:secret@database.example",
    "libsql:",
    "libsql://database.example?token=secret",
    "libsql://database.example?authToken=secret%zz",
    "libsql://database.example#secret",
  ])("refuses the database %j without repeating it", (address) => {
    expect(messageFor({ DATABASE_URL: address })).toBe(
      "DATABASE_URL must be an address, such as file:whox-that.db or libsql://database.example.",
    );
  });

  it.each([
    ["", "nothing"],
    [Buffer.alloc(31).toString("base64"), "31 bytes"],
    [Buffer.alloc(33).toString("base64"), "33 bytes"],
    [`${REPORTS_KEY} `, "a space at the end"],
    ["secret".repeat(8), "another text"],
  ])("refuses the key %j, with %s, without repeating it", (key) => {
    expect(messageFor({ REPORTS_KEY: key })).toBe(
      "REPORTS_KEY must be 32 random bytes in base64, such as the ones of `openssl rand -base64 32`.",
    );
  });

  it("names all the wrong variables at once", () => {
    expect(messageFor({ PORT: "x", HOST: "" })).toBe(
      "PORT must be a number from 1 to 65535.\nHOST must be an address, such as 127.0.0.1.",
    );
  });
});
