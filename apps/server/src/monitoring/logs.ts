import { type Context, type Logger, SeverityNumber } from "@opentelemetry/api";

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
}

/**
 * Where Fastify writes its logs: the same place as always, and also OpenTelemetry. `active` gives the trace that
 * is open, so Grafana can go from a line to its trace.
 */
export const createLogStream = (logger: Logger, active: () => Context, write: Write) => ({
  write(line: string): void {
    write(line);
    const { level, time, ...said } = JSON.parse(line) as Line;
    // They say which computer it is.
    delete said.pid;
    delete said.hostname;
    logger.emit({ ...LEVELS.get(level), timestamp: time, body: JSON.stringify(said), context: active() });
  },
});
