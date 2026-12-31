import type { Announcements } from "../sockets";
import type { Client, Log } from "./connection";
import { hear } from "./hearing";
import { named } from "./names";

export const CHANGES_CHANNEL = "changes";
export const CLOSINGS_CHANNEL = "closings";
const CONNECTIONS_CHANNEL = "connections";

export const createAnnouncements = (commands: Client, listening: Client, log: Log): Announcements => ({
  async now() {
    const [seconds, microseconds] = await commands.time();
    return Number(seconds) * 1_000_000 + Number(microseconds);
  },

  async connected({ personId, connectionId, at }) {
    await commands.publish(CONNECTIONS_CHANNEL, `${personId} ${connectionId} ${at}`);
  },

  listen({ changed, closed, connected, isBack }) {
    const channels = {
      [CHANGES_CHANNEL]: (name: string) => changed(named(name)),
      [CLOSINGS_CHANNEL]: (name: string) => closed(named(name)),
      [CONNECTIONS_CHANNEL]: (message: string) => {
        const [personId = "", connectionId = "", at] = message.split(" ");
        connected({ personId, connectionId, at: Number(at) });
      },
    };
    hear(listening, log, channels, isBack);
    commands.on("ready", isBack);
  },
});
