import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { decrypt } from "./encryption";
import type { Report } from "./entries";
import { createAnswerReporter, reportContentSchema } from "./reports";

const KEY = randomBytes(32);
const contentOf = ({ id, text }: Report) => reportContentSchema.parse(JSON.parse(decrypt(KEY, id, text)));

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
