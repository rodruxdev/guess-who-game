import type { Announcements } from "../sockets";
import type { Client } from "./connection";

/** Every server hears what any of them says here. Redis doesn't keep it for who isn't listening. */
export const GAMES_CHANNEL = "games";
const CONNECTIONS_CHANNEL = "connections";

export const createAnnouncements = (commands: Client, listening: Client): Announcements => ({
  async newConnection(personId, connectionId) {
    await commands.publish(CONNECTIONS_CHANNEL, `${personId} ${connectionId}`);
  },

  listen({ gameChanged, newConnection, isBack }) {
    const onConnection = (message: string) => {
      const [personId = "", connectionId = ""] = message.split(" ");
      newConnection(personId, connectionId);
    };
    // Subscribing again changes nothing, unless the connection was replaced by a new one.
    const subscribe = async () => {
      await listening.subscribe(GAMES_CHANNEL, gameChanged);
      await listening.subscribe(CONNECTIONS_CHANNEL, onConnection);
      isBack();
    };
    listening.on("ready", () => {
      subscribe().catch(() => {
        // The connection was lost again, so there will be another "ready".
      });
    });
    commands.on("ready", isBack);
  },
});
