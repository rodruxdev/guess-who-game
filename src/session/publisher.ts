/**
 * Keeps the last snapshot and tells everyone who listens when there is a new one.
 * Any version of the session can publish with it.
 */
export function createPublisher<T>(createSnapshot: () => T) {
  const listeners = new Set<() => void>();
  let snapshot = createSnapshot();
  return {
    subscribe(this: void, listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getSnapshot: (): T => snapshot,
    publish(this: void): void {
      snapshot = createSnapshot();
      listeners.forEach((listener) => listener());
    },
  };
}
