import type { FastifyInstance, FastifyRequest } from "fastify";
import { errorOf } from "./errors";
import { routeOf } from "./logs";

/** Starts to measure a request to this route. */
export type OpenRequest = (route: string) => {
  /** Runs a part of the request. What it calls is measured as a step of the request. */
  within(work: () => void): void;
  /** With "ok", or with the code of the error that was sent. */
  end(result: string): void;
};

/**
 * Measures each request, from its start to its answer. The ones of `/health` aren't measured: the hosting asks
 * so often that they would hide how many of the others fail.
 */
export function measureRequests(app: FastifyInstance, openRequest: OpenRequest) {
  const opened = new WeakMap<FastifyRequest, ReturnType<OpenRequest>>();

  app.addHook("onRequest", (request, _reply, next) => {
    const route = routeOf(request);
    if (route === "/health") return next();
    const measured = openRequest(route);
    opened.set(request, measured);
    measured.within(next);
  });
  // The body arrives in events of the connection, which are outside of the request. So this enters again.
  app.addHook("preValidation", (request, _reply, next) => {
    const measured = opened.get(request);
    if (measured) measured.within(next);
    else next();
  });
  app.addHook("onResponse", (request, reply, next) => {
    const measured = opened.get(request);
    if (!measured) return next();
    // First the line of the logs, which is a part of it too.
    measured.within(next);
    measured.end(errorOf(reply) ?? "ok");
  });
}
