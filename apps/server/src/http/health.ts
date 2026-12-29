import type { FastifyInstance } from "fastify";

/** What the server needs to work, by name. Each check fails if its part can't be used. */
export type Parts = Record<string, () => Promise<unknown>>;

/** The hosting asks often, and a part that hangs must not make it wait. */
const LIMIT_MS = 1000;

const works = (check: () => Promise<unknown>) =>
  new Promise<boolean>((resolve) => {
    const limit = setTimeout(() => resolve(false), LIMIT_MS);
    void check()
      .then(
        () => resolve(true),
        () => resolve(false),
      )
      .finally(() => clearTimeout(limit));
  });

export function addHealth(app: FastifyInstance, parts: Parts) {
  app.get("/health", async (_request, reply) => {
    const results = await Promise.all(
      Object.entries(parts).map(async ([name, check]) => ({ name, isWorking: await works(check) })),
    );
    const failing = results.filter(({ isWorking }) => !isWorking).map(({ name }) => name);
    if (failing.length === 0) return { status: "ok" };
    return reply.code(503).send({ status: "unavailable", failing });
  });
}
