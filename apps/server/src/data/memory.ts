import { ErrorReply } from "redis";
import type { Client } from "./connection";

/** The used part of the memory of Redis, from 0 to 1. Null if it has no maximum, or if this Redis doesn't tell it. */
export async function memoryUsed(redis: Client): Promise<number | null> {
  let info: string;
  try {
    info = await redis.info("memory");
  } catch (error) {
    // Some hosted ones don't allow this command.
    if (error instanceof ErrorReply) return null;
    throw error;
  }
  const valueOf = (name: string) => Number(new RegExp(`^${name}:(\\d+)`, "m").exec(info)?.[1] ?? 0);
  const [used, most] = [valueOf("used_memory"), valueOf("maxmemory")];
  return used > 0 && most > 0 ? used / most : null;
}
