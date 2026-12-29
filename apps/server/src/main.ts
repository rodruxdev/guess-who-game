import { readConfig } from "./config";
import { createRedis } from "./data";
import { createApp } from "./http";
import { createStop } from "./stop";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function configOrExit() {
  try {
    return readConfig(process.env);
  } catch (error) {
    return fail((error as Error).message);
  }
}

const config = configOrExit();
const redis = createRedis(config.redisUrl);
const app = createApp({ logLevel: config.logLevel, parts: { redis: redis.ping } });

const stop = createStop([() => app.close(), redis.close], app.log, (code) => process.exit(code));
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

redis.connect(app.log);
try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  fail(`The server can't listen on HOST and PORT (${(error as { code?: string }).code}).`);
}
