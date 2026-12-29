import type { FastifyReply, FastifyRequest } from "fastify";
import { LogController } from "fastify";

/** The pattern, such as /api/rooms/:code, because the real address may have the code of a private room. */
const routeOf = (request: FastifyRequest) => request.routeOptions.url ?? "unknown";

/** The lines of the stack right after the text of the error. None if the stack doesn't start with that text. */
function placesOf({ message, stack = "" }: Error) {
  // Such as "TypeError: " or "TypeError [ERR_INVALID_URL]: ".
  const name = /^[\w$]+( \[\w+\])?(: )?/.exec(stack)?.[0] ?? "";
  const start = name + message;
  if (!stack.startsWith(start)) return "";
  return /^(\n +at .*)*/.exec(stack.slice(start.length))?.[0].trim() ?? "";
}

/** Without the text of the error or its cause, which may repeat an address or what a person wrote. */
export const serializers = {
  err: (error: unknown) => {
    // Any value can be thrown.
    if (!(error instanceof Error)) return { type: typeof error, message: "(hidden)", stack: "" };
    const { code } = error as { code?: string };
    return { type: error.name, code, message: "(hidden)", stack: placesOf(error) };
  },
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
