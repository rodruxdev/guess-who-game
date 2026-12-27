export interface LoadQueue<T> {
  /** Rejects when the signal aborts, the load fails or it takes too long. */
  add: (url: string, signal: AbortSignal) => Promise<T>;
}

interface Options<T> {
  limit: number;
  timeoutMs: number;
  load: (url: string, signal: AbortSignal) => Promise<T>;
}

interface Job {
  signal: AbortSignal;
  run: () => Promise<void>;
  cancel: () => void;
}

/** Runs a few loads at a time, in order. A cancelled load never takes a place in the line. */
export function createLoadQueue<T>({ limit, timeoutMs, load }: Options<T>): LoadQueue<T> {
  const waiting: Job[] = [];
  let active = 0;

  const next = () => {
    while (active < limit) {
      const job = waiting.shift();
      if (!job) return;
      job.signal.removeEventListener("abort", job.cancel);
      active++;
      void job.run().finally(() => {
        active--;
        next();
      });
    }
  };

  return {
    add: (url, signal) =>
      new Promise<T>((resolve, reject) => {
        const aborted = () => reject(new DOMException("Load cancelled", "AbortError"));
        if (signal.aborted) return aborted();
        const job: Job = {
          signal,
          cancel() {
            waiting.splice(waiting.indexOf(job), 1);
            aborted();
          },
          async run() {
            const own = new AbortController();
            const stop = () => own.abort();
            signal.addEventListener("abort", stop, { once: true });
            const timer = setTimeout(stop, timeoutMs);
            const stopped = new Promise<never>((_, fail) =>
              own.signal.addEventListener("abort", () =>
                fail(new DOMException("Load stopped", "AbortError")),
              ),
            );
            const result = Promise.race([load(url, own.signal), stopped]);
            resolve(result);
            /* the caller hears about failures; the line only needs to go on */
            await result.catch(() => undefined);
            clearTimeout(timer);
            signal.removeEventListener("abort", stop);
          },
        };
        signal.addEventListener("abort", job.cancel, { once: true });
        waiting.push(job);
        next();
      }),
  };
}

/** Loads a picture that WebGL is allowed to read. */
export function loadPicture(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    signal.addEventListener("abort", () => {
      image.onload = image.onerror = null;
      image.src = "";
    });
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Picture failed to load"));
    image.src = url;
  });
}
