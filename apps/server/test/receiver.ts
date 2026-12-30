import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";

/** A label or an attribute, as it arrives. */
interface Attribute {
  readonly key: string;
  readonly value: { readonly stringValue?: string; readonly boolValue?: boolean; readonly intValue?: number };
}
interface Resource {
  readonly attributes: readonly Attribute[];
}
interface Point {
  readonly attributes: readonly Attribute[];
  readonly asDouble?: number;
  /** Of a duration. */
  readonly count?: number;
}
type Points = { readonly dataPoints: readonly Point[] };
interface Metric {
  readonly name: string;
  readonly sum?: Points;
  readonly gauge?: Points;
  readonly histogram?: Points;
}
interface Span {
  readonly name: string;
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string;
  readonly attributes: readonly Attribute[];
}
interface Bodies {
  "/v1/metrics": { resourceMetrics: { resource: Resource; scopeMetrics: { metrics: Metric[] }[] }[] };
  "/v1/traces": { resourceSpans: { resource: Resource; scopeSpans: { spans: Span[] }[] }[] };
  "/v1/logs": { resourceLogs: { resource: Resource; scopeLogs: { logRecords: { body: { stringValue: string } }[] }[] }[] };
}

export const labelsOf = (attributes: readonly Attribute[]) =>
  Object.fromEntries(attributes.map(({ key, value }) => [key, value.stringValue ?? value.boolValue ?? value.intValue]));

/** In the place of Grafana: it receives everything that a server sends, and keeps it as text. */
export async function startReceiver() {
  const received: { path: string; authorization?: string; text: string }[] = [];
  const server = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on("data", (part: Buffer) => parts.push(part));
    request.on("end", () => {
      const { authorization } = request.headers;
      received.push({ path: request.url ?? "", authorization, text: gunzipSync(Buffer.concat(parts)).toString() });
      response.setHeader("content-type", "application/json").end("{}");
    });
  }).listen(0, "127.0.0.1");
  await once(server, "listening");

  const bodies = <Path extends keyof Bodies>(path: Path) =>
    received.filter((one) => one.path === path).map(({ text }) => JSON.parse(text) as Bodies[Path]);
  const metrics = () =>
    bodies("/v1/metrics").flatMap((body) => body.resourceMetrics.flatMap((one) => one.scopeMetrics.flatMap((scope) => scope.metrics)));

  return {
    received,
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    /** The names of all the numbers. */
    names: () => new Set(metrics().map(({ name }) => name)),
    /** The last value of the series with these labels. */
    valueOf: (name: string, labels: Record<string, string | boolean> = {}) => {
      const last = metrics().findLast((metric) => metric.name === name);
      const points = (last?.sum ?? last?.gauge ?? last?.histogram)?.dataPoints ?? [];
      const point = points.find(({ attributes }) => {
        const own = labelsOf(attributes);
        return Object.entries(labels).every(([label, value]) => own[label] === value);
      });
      return point?.asDouble ?? point?.count;
    },
    spans: () => bodies("/v1/traces").flatMap((body) => body.resourceSpans.flatMap((one) => one.scopeSpans.flatMap((scope) => scope.spans))),
    logs: () =>
      bodies("/v1/logs").flatMap((body) =>
        body.resourceLogs.flatMap((one) => one.scopeLogs.flatMap((scope) => scope.logRecords.map((record) => record.body.stringValue))),
      ),
    resources: () => [
      ...bodies("/v1/metrics").flatMap((body) => body.resourceMetrics),
      ...bodies("/v1/traces").flatMap((body) => body.resourceSpans),
      ...bodies("/v1/logs").flatMap((body) => body.resourceLogs),
    ].map(({ resource }) => labelsOf(resource.attributes)),
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
