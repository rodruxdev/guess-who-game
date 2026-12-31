import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { decrypt } from "./encryption";
import type { Report } from "./entries";
import { createAnswerReporter, createReporter, type NewReport, reportContentSchema } from "./reports";

const KEY = randomBytes(32);
const newReport = createReporter(KEY);
const contentOf = ({ id, text }: Report) => reportContentSchema.parse(JSON.parse(decrypt(KEY, id, text)));

const REPORT: NewReport = { gameId: "1b9d", by: "player", reason: "offensive", name: "lynx", at: 5 };

it("has only the nickname of the other person, encrypted", () => {
  const report = newReport(REPORT);

  expect(report).toEqual({
    type: "report",
    id: "1b9d/player",
    reportedAt: 5,
    reason: "offensive",
    language: "en",
    text: expect.any(String) as string,
  });
  expect(contentOf(report)).toEqual({ name: "lynx" });
});

it("can come from any of the two sides, and about somebody without a nickname", () => {
  const report = newReport({ ...REPORT, by: "rival", name: null });

  expect(report.id).toBe("1b9d/rival");
  expect(contentOf(report)).toEqual({ name: null });
});

it("of an answer of the AI has the question, the answer and the character, all encrypted", () => {
  const content = { character: "Mira Vale", question: "Bald?", answer: "Yes, very" };

  const report = createAnswerReporter(KEY)({
    gameId: "1b9d",
    messageId: "m7",
    reason: "wrong_answer",
    language: "en",
    at: 5,
    ...content,
  });

  expect(report).toEqual({
    type: "report",
    id: "1b9d/m7",
    reportedAt: 5,
    reason: "wrong_answer",
    language: "en",
    text: expect.any(String) as string,
  });
  expect(contentOf(report)).toEqual(content);
  for (const secret of Object.values(content)) expect(report.text).not.toContain(secret);
});
