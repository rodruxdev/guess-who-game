import { randomBytes } from "node:crypto";
import type { Side } from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";
import { expect, it } from "vitest";
import { decrypt } from "./encryption";
import type { Report } from "./entries";
import { createAnswerReporter, createReporter, type NewReport, reportContentSchema } from "./reports";

const KEY = randomBytes(32);
const newReport = createReporter(KEY);
const contentOf = ({ id, text }: Report) => reportContentSchema.parse(JSON.parse(decrypt(KEY, id, text)));

const said = (role: Side, text: string): ChatMessage => ({ id: "m", role, text, status: "sent" });
const CHAT: readonly ChatMessage[] = [
  { id: "m", role: "system", key: "event.turnStarted", params: { side: "player", turnNumber: 1 } },
  said("player", "Bald?"),
  said("rival", "Something rude"),
  { id: "m", role: "rival", key: "chat.dontKnow", params: {} },
  said("rival", "And half an emoji \ud83d"),
  { id: "m", role: "system", key: "event.ended", params: { winner: "none", reason: "reported" } },
];
const REPORT: NewReport = {
  gameId: "1b9d",
  by: "player",
  reason: "offensive",
  language: "es",
  name: "Ben",
  messages: CHAT,
  at: 5,
};

it("has only the nickname and the texts of the other person, encrypted", () => {
  const report = newReport(REPORT);

  expect(report).toEqual({
    type: "report",
    id: "1b9d/player",
    reportedAt: 5,
    reason: "offensive",
    language: "es",
    text: expect.any(String) as string,
  });
  expect(contentOf(report)).toEqual({ name: "Ben", messages: ["Something rude", "And half an emoji \ud83d"] });
});

it("can come from any of the two sides, and about somebody without a nickname", () => {
  const report = newReport({ ...REPORT, by: "rival", name: null });

  expect(report.id).toBe("1b9d/rival");
  expect(contentOf(report)).toEqual({ name: null, messages: ["Bald?"] });
});

it("has the last 100 texts at most", () => {
  const messages = Array.from({ length: 120 }, (_, index) => said("rival", `Text ${index}`));

  const content = contentOf(newReport({ ...REPORT, messages }));

  expect(content).toEqual({ name: "Ben", messages: messages.slice(20).map((_, index) => `Text ${index + 20}`) });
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
