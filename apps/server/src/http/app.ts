import { fastify } from "fastify";
import type { FastifyInstance } from "fastify";
import { addHealth } from "./health";
import type { Parts } from "./health";
import { PrivateLogs, serializers } from "./logs";

interface AppOptions {
  logLevel: string;
  /** Where the logs go. By default, the standard output. */
  logTo?: { write(line: string): void };
  parts: Parts;
}

/** A browser keeps its connection after an answer. The server would wait for it before closing. */
function closeAfterAnswering(app: FastifyInstance) {
  let isClosing = false;
  app.addHook("preClose", (done) => {
    isClosing = true;
    done();
  });
  app.addHook("onSend", (_request, reply, payload, done) => {
    if (isClosing) reply.header("connection", "close");
    done(null, payload);
  });
}

export function createApp({ logLevel, logTo, parts }: AppOptions) {
  const app = fastify({
    logger: { level: logLevel, serializers, stream: logTo },
    logController: new PrivateLogs(),
  });
  closeAfterAnswering(app);
  addHealth(app, parts);
  return app;
}
