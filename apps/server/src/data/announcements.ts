import { ErrorReply } from "redis";
import type { Announcements } from "../sockets";
import { type Client, type Log, reasonOf } from "./connection";
import { named } from "./names";

/** Every server hears what any of them says here. Redis doesn't keep it for who isn't listening. */
export const CHANGES_CHANNEL = "changes";
export const CLOSINGS_CHANNEL = "closings";
const CONNECTIONS_CHANNEL = "connections";

const TRY_AGAIN_MS = 5_000;

export const createAnnouncements = (commands: Client, listening: Client, log: Log): Announcements => ({
  async now() {
    const [seconds, microseconds] = await commands.time();
    return Number(seconds) * 1_000_000 + Number(microseconds);
  },

  async connected({ personId, connectionId, at }) {
    await commands.publish(CONNECTIONS_CHANNEL, `${personId} ${connectionId} ${at}`);
  },

  listen({ changed, closed, connected, isBack }) {
    const onChange = (name: string) => changed(named(name));
    const onClosing = (name: string) => closed(named(name));
    const onConnection = (message: string) => {
      const [personId = "", connectionId = "", at] = message.split(" ");
      connected({ personId, connectionId, at: Number(at) });
    };
    let isRefused = false;
    // Subscribing again changes nothing, unless the connection was replaced by a new one.
    async function subscribe(): Promise<void> {
      try {
        await listening.subscribe(CHANGES_CHANNEL, onChange);
        await listening.subscribe(CLOSINGS_CHANNEL, onClosing);
        await listening.subscribe(CONNECTIONS_CHANNEL, onConnection);
      } catch (error) {
        // Without an answer, the connection was lost again, so there will be another "ready".
        if (!(error instanceof ErrorReply)) return;
        if (!isRefused) log.error({ reason: reasonOf(error) }, "Redis refused the announcements");
        isRefused = true;
        setTimeout(() => void subscribe(), TRY_AGAIN_MS);
        return;
      }
      isRefused = false;
      isBack();
    }
    listening.on("ready", () => void subscribe());
    commands.on("ready", isBack);
  },
});
