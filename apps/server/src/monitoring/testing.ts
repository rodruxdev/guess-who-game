import { type Attributes, SpanStatusCode } from "@opentelemetry/api";
import type { ReadableLogRecord } from "@opentelemetry/sdk-logs";
import { AggregationTemporality, type ResourceMetrics } from "@opentelemetry/sdk-metrics";
import type { ReadableSpan } from "@opentelemetry/sdk-trace";
import type { Exporters } from "./exporters";
import { createMonitor } from "./monitoring";

const rest = { forceFlush: () => Promise.resolve(), shutdown: () => Promise.resolve() };

/** A monitor that sends everything to these lists, and nothing outside. Most of it only arrives after `stop`. */
export function newMonitor(others: Partial<Exporters> = {}) {
  const spans: ReadableSpan[] = [];
  const records: ReadableLogRecord[] = [];
  const numbers: ResourceMetrics[] = [];
  /** The lines of the standard output. */
  const lines: string[] = [];
  const exporters: Exporters = {
    traces: {
      ...rest,
      export(items, done) {
        spans.push(...items);
        done({ code: 0 });
      },
    },
    logs: {
      ...rest,
      export(items, done) {
        records.push(...items);
        done({ code: 0 });
      },
    },
    numbers: {
      ...rest,
      export(items, done) {
        numbers.push(items);
        done({ code: 0 });
      },
      selectAggregationTemporality: () => AggregationTemporality.CUMULATIVE,
    },
    ...others,
  };
  const monitor = createMonitor({ exporters, version: "1.2.3", write: (line) => void lines.push(line) });

  /** The last value of the series with all these labels. For a duration, how many there were. */
  function valueOf(name: string, labels: Attributes = {}): number | undefined {
    const metrics = numbers.at(-1)?.scopeMetrics.flatMap((scope) => scope.metrics) ?? [];
    const points = metrics.find(({ descriptor }) => descriptor.name === name)?.dataPoints ?? [];
    const point = points.find(({ attributes }) =>
      Object.entries(labels).every(([label, value]) => attributes[label] === value),
    );
    return typeof point?.value === "object" ? point.value.count : point?.value;
  }

  /** Each step with the name of the one that contains it, in the order of their ends. */
  const steps = () =>
    spans.map(({ name, attributes, status, parentSpanContext }) => ({
      name,
      attributes,
      hasFailed: status.code === SpanStatusCode.ERROR,
      inside: spans.find((span) => span.spanContext().spanId === parentSpanContext?.spanId)?.name ?? null,
    }));

  return { monitor, spans, records, numbers, lines, valueOf, steps };
}
