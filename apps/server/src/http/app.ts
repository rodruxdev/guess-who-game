import { fastify } from "fastify";
import { closeWithoutWaiting } from "./closing";
import { addHealth } from "./health";
import type { Parts } from "./health";
import { PrivateLogs, serializers } from "./logs";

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
  });
  closeWithoutWaiting(app);
  addHealth(app, parts);
  return app;
}
