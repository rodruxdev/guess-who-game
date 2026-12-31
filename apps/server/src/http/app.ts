import { fastify } from "fastify";
import { closeWithoutWaiting } from "./closing";
import { answerError, hideErrors, sendError } from "./errors";
import { addHeaders, safeHeaders } from "./headers";
import { addHealth } from "./health";
import type { Parts } from "./health";
import { PrivateLogs, serializers } from "./logs";
import { isSameHost } from "./origin";
import { measureRequests, type OpenRequest } from "./requests";

/** More than enough for any request. */
const MAX_BODY_BYTES = 16 * 1024;
/** For a request to arrive complete. Without it, a slow one could keep its connection open for free. */
const REQUEST_MS = 30_000;
/** How often Node looks for the late ones. */
const LATE_CHECK_MS = 5_000;

interface AppOptions {
  logLevel: string;
  /** Where the logs go. By default, the standard output. */
  logTo?: { write(line: string): void };
  /** How many proxies of ours are in front. Each one adds an address to `x-forwarded-for`. */
  proxies?: number;
  /** For the address that people see. */
  isHttps?: boolean;
  parts: Parts;
  /** Measures the requests. */
  openRequest?: OpenRequest;
}

export function createApp({ logLevel, logTo, proxies = 0, isHttps = false, parts, openRequest }: AppOptions) {
  const headers = safeHeaders(isHttps);
  const app = fastify({
    logger: { level: logLevel, serializers, stream: logTo },
    logController: new PrivateLogs(),
    bodyLimit: MAX_BODY_BYTES,
    requestTimeout: REQUEST_MS,
    // By default, Node gives 60 seconds to the headers. With more than the whole request, it changes one time for the other.
    http: { headersTimeout: REQUEST_MS, connectionsCheckingInterval: LATE_CHECK_MS },
    // From the connection itself back to the first address of the header. Anybody can write more of them there,
    // but only before the ones of our proxies. With a number, Fastify would trust none.
    trustProxy: (_address, position) => position < proxies,
    // For an address that can't be read, which never reaches the hooks or the error handler.
    frameworkErrors: (error, request, reply) => void answerError(error, request, reply.headers(headers)),
  });
  closeWithoutWaiting(app);
  hideErrors(app);
  addHeaders(app, headers);
  // Before the others, so it also sees what they refuse.
  if (openRequest) measureRequests(app, openRequest);
  app.addHook("onRequest", (request, reply, next) => {
    if (request.method === "POST" && !isSameHost(request.headers)) sendError(reply, "invalid_request");
    else next();
  });
  addHealth(app, parts);
  return app;
}
