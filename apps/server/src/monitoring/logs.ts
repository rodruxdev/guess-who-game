import { type Context, type Logger, SeverityNumber } from "@opentelemetry/api";
import { createSample } from "./sample";

export type Write = (line: string) => void;

/** By the numbers that Fastify writes in its logs. */
const LEVELS = new Map([
  [10, { severityText: "TRACE", severityNumber: SeverityNumber.TRACE }],
  [20, { severityText: "DEBUG", severityNumber: SeverityNumber.DEBUG }],
  [30, { severityText: "INFO", severityNumber: SeverityNumber.INFO }],
  [40, { severityText: "WARN", severityNumber: SeverityNumber.WARN }],
  [50, { severityText: "ERROR", severityNumber: SeverityNumber.ERROR }],
  [60, { severityText: "FATAL", severityNumber: SeverityNumber.FATAL }],
]);

interface Line {
  level: number;
  time: number;
  pid?: number;
  hostname?: string;
  msg?: string;
  /** Of a request, as its status. */
  route?: string;
  status?: number;
}

/**
 * Where Fastify writes its logs: the same place as always, and also a sample of the same lines to OpenTelemetry.
 * `active` gives the trace that is open, so Grafana can go from a line to its trace.
 */
export function createLogStream(logger: Logger, active: () => Context, write: Write) {
  const fits = createSample();
  return {
    write(line: string): void {
      write(line);
      const { level, time, ...said } = JSON.parse(line) as Line;
      if (!fits([level, said.msg, said.route, said.status].join())) return;
      // They say which computer it is.
      delete said.pid;
      delete said.hostname;
      logger.emit({ ...LEVELS.get(level), timestamp: time, body: JSON.stringify(said), context: active() });
    },
  };
}
