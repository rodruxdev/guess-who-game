import type { FastifyReply, FastifyRequest } from "fastify";
import { LogController } from "fastify";

/** The pattern, such as /api/rooms/:code, because the real address may have the code of a private room. */
const routeOf = (request: FastifyRequest) => request.routeOptions.url ?? "unknown";

/** Without the text of the error, which may repeat an address or what a person wrote. */
export const serializers = {
  err: (error: Error & { code?: string }) => ({
    type: error.name,
    code: error.code,
    message: "(hidden)",
    stack: (error.stack ?? "")
      .split("\n")
      .filter((line) => /^\s+at /.test(line))
      .join("\n"),
  }),
};

function logFailure(error: Error, request: FastifyRequest) {
  request.log.error({ route: routeOf(request), err: error }, "The server failed");
}

/** Replaces the lines of Fastify that have the address or the text of an error. */
export class PrivateLogs extends LogController {
  override incomingRequest() {}
  override routeNotFound() {}

  override requestCompleted(_error: unknown, request: FastifyRequest, reply: FastifyReply) {
    const route = routeOf(request);
    if (route === "/health" && reply.statusCode < 400) return;
    request.log.info(
      { method: request.method, route, status: reply.statusCode, ms: Math.round(reply.elapsedTime) },
      "request",
    );
  }

  override defaultErrorLog(error: Error, request: FastifyRequest, reply: FastifyReply) {
    if (reply.statusCode >= 500) logFailure(error, request);
  }
  override writeHeadError = logFailure;
  override replyAlreadySent = logFailure;
  override headersAlreadySent = logFailure;
}
