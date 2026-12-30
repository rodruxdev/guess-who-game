import { networksOf } from "../http";

/** Much more than the people of a home. Each one uses memory of the server. */
const MAX_OPEN = 100;

/** Counts the open connections of each network in this server. It has the addresses only while they are open. */
export function createOpenSockets() {
  const open = new Map<string, number>();
  const countOf = (network: string) => open.get(network) ?? 0;

  return {
    /** Counts one more of this address. Gives how to release it, or null if its network has too many. */
    take(address: string): (() => void) | null {
      const networks = networksOf(address);
      if (networks.some(({ network, times }) => countOf(network) >= MAX_OPEN * times)) return null;
      for (const { network } of networks) open.set(network, countOf(network) + 1);
      return () => {
        for (const { network } of networks) {
          if (countOf(network) > 1) open.set(network, countOf(network) - 1);
          else open.delete(network);
        }
      };
    },
  };
}
