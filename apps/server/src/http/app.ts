import { fastify } from "fastify";
import { closeWithoutWaiting } from "./closing";
import { answerError, hideErrors, sendError } from "./errors";
import { addHealth } from "./health";
import type { Parts } from "./health";
import { PrivateLogs, serializers } from "./logs";
import { isSameHost } from "./origin";

/** More than enough for any request. */
const MAX_BODY_BYTES = 16 * 1024;

interface AppOptions {
  logLevel: string;
  /** Where the logs go. By default, the standard output. */
  logTo?: { write(line: string): void };
  parts: Parts;
}

export function createApp({ logLevel, logTo, parts }: AppOptions) {
  const app = fastify({
    logger: { level: logLevel, serializers, stream: logTo },
    logController: new PrivateLogs(),
    bodyLimit: MAX_BODY_BYTES,
    // For an address that can't be read, which never reaches the error handler.
    frameworkErrors: (error, request, reply) => void answerError(error, request, reply),
  });
  closeWithoutWaiting(app);
  hideErrors(app);
  app.addHook("onRequest", ({ method, headers }, reply, next) => {
    if (method === "POST" && !isSameHost(headers)) sendError(reply, "invalid_request");
    else next();
  });
  addHealth(app, parts);
  return app;
}
