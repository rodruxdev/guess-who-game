import { HTTP_STATUS } from "@whox-that/core/protocol";
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { logFailure } from "./logs";

type Code = keyof typeof HTTP_STATUS;

const sent = new WeakMap<FastifyReply, Code>();
/** The code of the error that a request got, for who measures it. */
export const errorOf = (reply: FastifyReply) => sent.get(reply);

export function sendError(reply: FastifyReply, code: Code, status: number = HTTP_STATUS[code]) {
  sent.set(reply, code);
  return reply.code(status).send({ error: { code } });
}

/** The browser gets a code. The text of an error may repeat what it sent, or say how the server works. */
export function answerError(error: FastifyError, request: FastifyRequest, reply: FastifyReply) {
  // Any value can be thrown, also null.
  const { statusCode = 500 } = (error as FastifyError | null) ?? {};
  if (statusCode < 500) return sendError(reply, "invalid_request");
  logFailure(error, request);
  return sendError(reply, "server_error");
}

export function hideErrors(app: FastifyInstance) {
  app.setErrorHandler(answerError);
  app.setNotFoundHandler((_request, reply) => sendError(reply, "invalid_request", 404));
}
