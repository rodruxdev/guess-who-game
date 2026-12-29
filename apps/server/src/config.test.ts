import { describe, expect, it } from "vitest";
import { readConfig } from "./config";

function messageFor(environment: Record<string, string>) {
  try {
    readConfig(environment);
  } catch (error) {
    return (error as Error).message;
  }
}

describe("readConfig", () => {
  it("works without any variable", () => {
    expect(readConfig({})).toEqual({
      port: 3000,
      host: "127.0.0.1",
      redisUrl: "redis://127.0.0.1:6379",
      logLevel: "info",
    });
  });

  it("takes the values of the variables and ignores the others", () => {
    const environment = {
      PORT: "8081",
      HOST: "0.0.0.0",
      REDIS_URL: "rediss://user:password@redis.example:6380/1",
      LOG_LEVEL: "warn",
      HOME: "/home/someone",
    };

    expect(readConfig(environment)).toEqual({
      port: 8081,
      host: "0.0.0.0",
      redisUrl: "rediss://user:password@redis.example:6380/1",
      logLevel: "warn",
    });
  });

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
  ])("names %s when it is %j, and never its value", (name, value, message) => {
    expect(messageFor({ [name]: value })).toBe(message);
  });

  it("names all the wrong variables at once", () => {
    expect(messageFor({ PORT: "x", HOST: "" })).toBe(
      "PORT must be a number from 1 to 65535.\nHOST must be an address, such as 127.0.0.1.",
    );
  });
});
