import type { IncomingMessage, ServerResponse } from "node:http";
import type { Socket } from "node:net";
import type { FastifyInstance } from "fastify";

/** Time for the open requests to get their answer. */
const LIMIT_MS = 5_000;

/** By default, closing waits for every connection, also for the ones that a browser opens in advance. */
export function closeWithoutWaiting(app: FastifyInstance) {
  const connections = new Set<Socket>();
  const answering = new Set<IncomingMessage>();
  let isClosing = false;

  app.server.on("connection", (connection: Socket) => {
    connections.add(connection);
    connection.on("close", () => connections.delete(connection));
  });
  app.server.on("request", (request: IncomingMessage, response: ServerResponse) => {
    answering.add(request);
    response.on("close", () => answering.delete(request));
  });

  app.addHook("preClose", (done) => {
    isClosing = true;
    const inUse = new Set([...answering].filter(({ complete }) => complete).map(({ socket }) => socket));
    for (const connection of connections) if (!inUse.has(connection)) connection.destroy();
    setTimeout(() => {
      for (const connection of connections) connection.destroy();
    }, LIMIT_MS).unref();
    done();
  });
  // Without this, the browser keeps the connection after its answer.
  app.addHook("onSend", (_request, reply, payload, done) => {
    if (isClosing) reply.header("connection", "close");
    done(null, payload);
  });
}
