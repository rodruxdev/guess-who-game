import { readConfig } from "./config";
import { createRedis } from "./data";
import { createApp } from "./http";
import { createStop } from "./stop";

function configOrExit() {
  try {
    return readConfig(process.env);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

const config = configOrExit();
const redis = createRedis(config.redisUrl);
const app = createApp({ logLevel: config.logLevel, parts: { redis: redis.ping } });

const stop = createStop([() => app.close(), redis.close], app.log, (code) => process.exit(code));
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

redis.connect(app.log);
await app.listen({ host: config.host, port: config.port });
