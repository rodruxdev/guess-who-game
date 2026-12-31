import { ErrorReply } from "redis";
import { type Client, type Log, reasonOf } from "./connection";

const TRY_AGAIN_MS = 5_000;

/**
 * Hears what any server says in these channels, by their names. Redis doesn't keep it for who isn't listening. So
 * `isBack` tells when it hears again, also the first time.
 */
export function hear(
  listening: Client,
  log: Log,
  channels: Readonly<Record<string, (message: string) => void>>,
  isBack: () => void,
): void {
  let isRefused = false;
  // Subscribing again changes nothing, unless the connection was replaced by a new one.
  async function subscribe(): Promise<void> {
    try {
      for (const [name, receive] of Object.entries(channels)) await listening.subscribe(name, receive);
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
  if (listening.isReady) void subscribe();
}
