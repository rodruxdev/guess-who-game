import { readConfig } from "../src/config";
import { createArchive } from "../src/data";
import { decrypt, type Report, reportContentSchema } from "../src/records";

interface ReportsOptions {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly print: (line: string) => void;
}

/** What can move the cursor of a terminal, change its colors or turn a line around. */
const CONTROLS = /[\p{Cc}\p{Bidi_Control}]/gu;
/** For what a person wrote. */
const safe = (text: string) => text.replace(CONTROLS, "\u{FFFD}");

/** Null if it can't be read. */
function contentOf({ id, text }: Report, key: Buffer) {
  try {
    return reportContentSchema.parse(JSON.parse(decrypt(key, id, text)));
  } catch {
    return null;
  }
}

function describe(report: Report, key: Buffer): string[] {
  const { reportedAt, reason, language } = report;
  const date = new Date(reportedAt).toISOString().slice(0, 16).replace("T", " ");
  const title = `${date} UTC, reason: ${reason ?? "none"}, language: ${language}`;
  const content = contentOf(report, key);
  if (!content) return [title, "  It can't be decrypted. It was written with another REPORTS_KEY, or changed later."];
  if ("answer" in content) {
    const { character, question, answer } = content;
    return [title, `  Character: ${character}`, `  Question: ${safe(question)}`, `  Answer: ${safe(answer)}`];
  }
  const { name, messages } = content;
  return [
    title,
    `  Nickname: ${name === null ? "none" : safe(name)}`,
    ...(messages.length > 0 ? messages.map((text) => `  > ${safe(text)}`) : ["  They wrote nothing."]),
  ];
}

async function run({ env, print }: ReportsOptions) {
  const { databaseUrl, reportsKey } = readConfig(env);
  // The token of a hosted one comes after the "?".
  print(`Database: ${databaseUrl.split("?", 1)[0]}`);
  // Without the migrations: only a server changes the tables, never who looks at them.
  const archive = createArchive({ url: databaseUrl });
  try {
    const reports = await archive.reports();
    print(`Reports: ${reports.length}`);
    for (const line of reports.flatMap((report) => ["", ...describe(report, reportsKey)])) print(line);
  } finally {
    await archive.close();
  }
}

/** Shows all the reports, the newest one first. Returns the code for the end of the process. */
export async function runReports(options: ReportsOptions): Promise<number> {
  try {
    await run(options);
    return 0;
  } catch (error) {
    options.print((error as Error).message);
    return 1;
  }
}
