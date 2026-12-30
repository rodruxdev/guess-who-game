import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { AggregationTemporalityPreference, OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import type { LogRecordExporter } from "@opentelemetry/sdk-logs";
import type { PushMetricExporter } from "@opentelemetry/sdk-metrics";
import type { SpanExporter } from "@opentelemetry/sdk-trace";

/** What sends each thing. */
export interface Exporters {
  readonly traces: SpanExporter;
  readonly numbers: PushMetricExporter;
  readonly logs: LogRecordExporter;
}

type Settings = NonNullable<ConstructorParameters<typeof OTLPTraceExporter>[0]>;

/** With all its tries. If nobody answers in this time, what it was sending is lost. */
const LIMIT_MS = 10_000;
/** A batch on its way, and the 4 of a full queue when the server stops. */
const MAX_AT_ONCE = 5;

/**
 * Sends to any server that understands OpenTelemetry, such as Grafana. Without all these values, the library
 * would look for them in the environment.
 */
export function createExporters(endpoint: string, headers: Record<string, string>): Exporters {
  const settingsFor = (what: "traces" | "metrics" | "logs") => ({
    url: `${endpoint.replace(/\/$/, "")}/v1/${what}`,
    headers,
    compression: "gzip" as Settings["compression"],
    timeoutMillis: LIMIT_MS,
    concurrencyLimit: MAX_AT_ONCE,
  });
  return {
    traces: new OTLPTraceExporter(settingsFor("traces")),
    numbers: new OTLPMetricExporter({
      ...settingsFor("metrics"),
      // Each time, the total since the server started. So a lost one changes nothing.
      temporalityPreference: AggregationTemporalityPreference.CUMULATIVE,
    }),
    logs: new OTLPLogExporter(settingsFor("logs")),
  };
}

interface Result {
  readonly code: number;
  readonly error?: Error & { readonly code?: string | number };
}
type Send = (items: never, done: (result: Result) => void) => void;

/** A status of the server, a code of the network, or why there is none. The text of an error may have an address. */
function reasonOf({ error }: Result): string | number {
  if (error?.code !== undefined) return error.code;
  // For 429, 502, 503 and 504, the library doesn't say which one it was.
  return error?.name === "OTLPExporterError" ? "try_later" : "no_answer";
}

/** The same exporter, which tells when it stops working. Only once, until it works again. */
export function telling<Exporter extends { export: Send }>(
  exporter: Exporter,
  tell: (reason: string | number) => void,
): Exporter {
  const send: Send = exporter.export.bind(exporter);
  let hasFailed = false;
  exporter.export = (items, done) =>
    send(items, (result) => {
      const isFine = result.code === 0;
      if (!isFine && !hasFailed) tell(reasonOf(result));
      hasFailed = !isFine;
      done(result);
    });
  return exporter;
}
