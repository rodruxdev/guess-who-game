import { randomUUID } from "node:crypto";
import { type Attributes, createNoopMeter, SpanStatusCode, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";
import { MeterProvider, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { BatchSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import type { Reply } from "@whox-that/core/protocol";
import { atMost } from "../stop";
import { type Exporters, telling } from "./exporters";
import { createLogStream, type Write } from "./logs";
import { createNumbers, type Entrance, type Numbers, type Part, type Readings } from "./numbers";
import { createSample } from "./sample";
import { lookedAt, type Looks, watched } from "./watching";

const NAME = "whox-that-server";

/** The free plan of Grafana counts one number of each series per minute. */
const NUMBERS_EVERY_MS = 60_000;
/** What doesn't fit in the queue is lost, so an address that doesn't answer can't fill the memory. */
const QUEUE = { maxQueueSize: 2_048, maxExportBatchSize: 512, scheduledDelayMillis: 5_000 };
/** A little more than the exporters give themselves, for one that never says how it went. */
const LIMIT_MS = 15_000;
/** To send what is left when the server stops. */
const STOP_MS = 1_000;
/** A trace that takes longer than this has to be seen. */
const SLOW_SECONDS = 1;

/** A request that is being measured. */
interface MeasuredRequest {
  /** Runs this inside of its trace. */
  readonly within: (work: () => void) => void;
  /** With "ok", or with the code of the error that it got. */
  readonly end: (result: string) => void;
}

/** Measures the server from outside, so almost none of its parts knows it. */
export interface Monitor {
  /**
   * The same object, where each call that gives a promise is measured with its own name: how long it takes, and if it
   * fails. So are the calls to the objects that it has or gives, such as "gameStore.save". Inside a request, a message
   * or a turn of the rival, each one is also a step of its trace. Each call to the rival is a trace of its own.
   */
  watch<Service extends object>(part: Part, service: Service): Service;
  /** The same object. When a call to one of these methods goes well, its function receives the result. */
  after<Service extends object>(service: Service, looks: Looks<Service>): Service;
  /** Starts a trace for a request to this route. Without monitoring there is none, as with the next two. */
  readonly request?: (route: string) => MeasuredRequest;
  /** Answers a socket message as a trace of its own. */
  readonly message?: (name: string, answer: () => Promise<Reply>) => Promise<Reply>;
  /** For the logs of the app, which also go to the standard output. */
  readonly logTo?: { write(line: string): void };
  readonly count: Omit<Numbers, "observe">;
  /** Once, when the server has everything. */
  observe(readings: Readings): void;
  /** Sends what is left, in 1 second at most. It doesn't fail. */
  readonly stop: () => Promise<unknown>;
}

/** Does nothing, and costs nothing. */
const SILENT: Monitor = {
  watch: (_part, service) => service,
  after: (service) => service,
  count: createNumbers(createNoopMeter()),
  observe: () => undefined,
  stop: () => Promise.resolve(),
};

export interface MonitorOptions {
  /** Null for no monitoring. */
  readonly exporters: Exporters | null;
  readonly version: string;
  /** By default, to the standard output. */
  readonly write?: Write;
}

/** The type and the code of an error. Its text may repeat an address or what a person wrote. */
function describe(error: unknown): Attributes {
  if (!(error instanceof Error)) return { error_type: typeof error };
  const { code } = error as { code?: unknown };
  const hasCode = typeof code === "string" || typeof code === "number";
  return hasCode ? { error_type: error.name, error_code: code } : { error_type: error.name };
}

/** Starts OpenTelemetry. It never uses the global objects of the library, so everything goes through this monitor. */
export function createMonitor({
  exporters,
  version,
  write = (line) => void process.stdout.write(line),
}: MonitorOptions): Monitor {
  if (!exporters) return SILENT;

  /** Straight to the output. In the logs of the app, it would be one more thing to send. */
  const told = <Name extends keyof Exporters>(what: Name): Exporters[Name] =>
    telling(exporters[what], (reason) => {
      write(`${JSON.stringify({ level: 40, time: Date.now(), what, reason, msg: "The monitoring doesn't arrive" })}\n`);
    });
  const resource = resourceFromAttributes({
    "service.name": NAME,
    "service.version": version,
    // A random one. Without it, the numbers of two servers would be mixed.
    "service.instance.id": randomUUID(),
  });
  const contexts = new AsyncLocalStorageContextManager();
  const spanProcessors = [new BatchSpanProcessor({ exporter: told("traces"), ...QUEUE, exportTimeoutMillis: LIMIT_MS })];
  const traces = new TracerProvider({ resource, spanProcessors });
  const processors = [new BatchLogRecordProcessor({ exporter: told("logs"), ...QUEUE, exportTimeoutMillis: LIMIT_MS })];
  const logs = new LoggerProvider({ resource, processors });
  const reader = new PeriodicExportingMetricReader({
    exporter: told("numbers"),
    exportIntervalMillis: NUMBERS_EVERY_MS,
    exportTimeoutMillis: LIMIT_MS,
  });
  const meters = new MeterProvider({ resource, readers: [reader] });

  const tracer = traces.getTracer(NAME);
  const { observe, ...count } = createNumbers(meters.getMeter(NAME));
  const fits = createSample();

  /** Starts some work. It is a trace of its own, or a step of the trace that is open here, if there is one. */
  function open(name: string, labels: Attributes, isTrace: boolean) {
    const from = performance.now();
    const outside = contexts.active();
    // What a message leaves running after its answer isn't a part of it.
    const isStep = !isTrace && (trace.getSpan(outside)?.isRecording() ?? false);
    const start = (startTime?: number) =>
      tracer.startSpan(name, { root: isTrace, attributes: labels, startTime }, outside);
    const span = isStep || (isTrace && fits(name)) ? start() : null;
    const without = isTrace ? trace.deleteSpan(outside) : outside;
    const inside = span ? trace.setSpan(outside, span) : without;
    return {
      within: <Result>(work: () => Result): Result => contexts.with(inside, work),
      /** Gives the seconds that it took. */
      end: (result: string, hasFailed: boolean, details: Attributes = {}): number => {
        const seconds = (performance.now() - from) / 1_000;
        // It didn't fit, but something is wrong. It is written now, without its steps.
        const isNeeded = !span && isTrace && (hasFailed || seconds > SLOW_SECONDS) && fits(`${name}, failed or slow`);
        const written = isNeeded ? start(Date.now() - seconds * 1_000) : span;
        written?.setAttributes({ result, ...details });
        if (hasFailed) written?.setStatus({ code: SpanStatusCode.ERROR });
        written?.end();
        return seconds;
      },
    };
  }

  /** Measures a call. If it doesn't give a promise, it isn't counted. */
  function call(service: Part, operation: string, work: () => unknown): unknown {
    const step = open(`${service} ${operation}`, { service, operation }, service === "rival");
    const given = step.within(work);
    if (!(given instanceof Promise)) return given;
    return given.then(
      (value: unknown) => {
        count.called(service, operation, "ok", step.end("ok", false));
        return value;
      },
      (error: unknown) => {
        count.called(service, operation, "failed", step.end("failed", true, describe(error)));
        throw error;
      },
    );
  }

  /** A request or a message, which are always a trace. */
  function enter(entrance: Entrance, operation: string) {
    const { within, end } = open(`${entrance} ${operation}`, { entrance, operation }, true);
    return {
      within,
      end: (result: string) => count.answered(entrance, operation, result, end(result, result === "server_error")),
    };
  }

  return {
    watch: (part, service) => watched(service, (name, work) => call(part, name, work)),
    after: lookedAt,
    request: (route) => enter("http", route),
    async message(name, answer) {
      const { within, end } = enter("socket", name);
      const reply = await within(answer);
      end(reply.ok ? "ok" : reply.error.code);
      return reply;
    },
    logTo: createLogStream(logs.getLogger(NAME), () => contexts.active(), write),
    count,
    observe,
    stop: atMost(STOP_MS, () => Promise.allSettled([traces.shutdown(), logs.shutdown(), meters.shutdown()])),
  };
}
