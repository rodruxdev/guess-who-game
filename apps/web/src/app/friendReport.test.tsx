import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameState } from "@whox-that/core/game";
import type { RoomMessage } from "@whox-that/core/protocol";
import { play } from "@whox-that/core/rival/testing";
import { guest } from "../session/testing";
import {
  ANA,
  button,
  friendGame,
  friendStarted,
  isBlocked,
  openGame,
  openRoom,
  refused,
  ROOM,
  said,
  WAITING,
} from "./testing";

afterEach(() => vi.unstubAllGlobals());

const settings = { language: "en", timerMinutes: null } as const;
const WITH_CHAT = [
  "with chat",
  { state: "playing", settings: { ...settings, callMode: false } } satisfies Partial<RoomMessage>,
  friendStarted(),
] as const;
const ON_A_CALL = [
  "on a call",
  { state: "playing", settings: { ...settings, callMode: true } } satisfies Partial<RoomMessage>,
  friendStarted({ callMode: true }),
] as const;
const BOTH = [WITH_CHAT, ON_A_CALL];
const reported = (state: GameState): GameState => play(state, ["player", { type: "report" }]);

type App = Awaited<ReturnType<typeof openRoom>>;
const inDialog = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name });
const reason = (name: string) => screen.getByRole("radio", { name });
const home = () => screen.queryByRole("heading", { name: "Whox that?" });
const THANKS = "Thank you, we have your report.";
const reports = ({ server }: App) => server.socket.sent.flatMap(({ name, data }) => (name === "report" ? [data] : []));
/** From the menu, up to the message. */
async function leaveAndReport({ user }: App): Promise<void> {
  await user.click(button("Leave and report"));
  await user.click(inDialog("Leave and report"));
}

describe.each(BOTH)("leaving and reporting, in a game %s", (kind, room, state) => {
  const open = (options?: Parameters<typeof openRoom>[2]) => openRoom(room, state, options);

  it("asks first, and going on with the game is the main choice", async () => {
    const app = await open();
    const { user, server } = app;
    expect(button("Give up").nextElementSibling).toBe(button("Leave and report"));
    await user.click(button("Leave and report"));
    const dialog = screen.getByRole("dialog", { name: "Leave and report Ana?" });
    expect(dialog).toHaveTextContent("The game ends and nobody wins.");
    const canRead = "We can read what Ana wrote in this game.";
    const canNotHear = "We don't hear your call, so we don't know what Ana said.";
    expect(dialog).toHaveTextContent(kind === "on a call" ? canNotHear : canRead);
    expect(dialog).not.toHaveTextContent(kind === "on a call" ? canRead : canNotHear);
    expect(screen.getByRole("group", { name: "Reason (optional)" })).toBeVisible();
    expect(reason("I'd rather not say")).toBeChecked();
    expect(inDialog("Keep playing")).toHaveClass("bg-orange");
    await user.click(inDialog("Keep playing"));
    expect(button("Leave and report")).toHaveFocus();
    expect(server.names()).toEqual(["watch"]);
  });

  it.each([
    ["Offensive messages", { reason: "offensive" }],
    ["Doesn't play fair", { reason: "unfair" }],
    ["I'd rather not say", {}],
  ])("sends the reason: %s", async (name, data) => {
    const app = await open();
    await app.user.click(button("Leave and report"));
    await app.user.click(reason(name));
    await app.user.click(inDialog("Leave and report"));
    expect(reports(app)).toEqual([data]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("leaves only after the report is there, goes home and says thank you once", async () => {
    const app = await open();
    const { user, server } = app;
    await leaveAndReport(app);
    expect(server.names()).toEqual(["watch", "report"]);
    expect(isBlocked(button("Leave and report"))).toBe(false);
    // The end arrives before the replies, but the person is going home.
    await server.showRoom({ ...room, state: "ended" }, reported(state));
    expect(screen.getByRole("heading", { name: "Your game with Ana" })).toBeInTheDocument();
    await server.reply();
    expect(server.names()).toEqual(["watch", "report", "leave"]);
    expect(home()).toBeNull();
    await server.reply();
    expect(home()).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent(THANKS);
    await server.answer(guest());
    expect(screen.getByRole("status")).toHaveTextContent(THANKS);

    await user.click(button("Play against the simple rival"));
    await server.answer({ gameId: "game-2" });
    await server.open();
    await server.show(friendStarted(), { id: "game-2" });
    await server.reply();
    await user.click(button("Leave"));
    await user.click(inDialog("Leave"));
    expect(home()).toBeVisible();
    expect(screen.queryByText(THANKS)).toBeNull();
  });

  it.each<[string, (server: App["server"]) => Promise<void>]>([
    ["the server refuses it", (server) => server.reply(refused("server_error"))],
    ["the connection is lost", (server) => server.lose()],
  ])("goes home anyway when only leaving fails: %s", async (_, fail) => {
    const app = await open();
    const { server } = app;
    await leaveAndReport(app);
    await server.reply();
    await fail(server);
    expect(home()).toBeVisible();
    expect(screen.getByText(THANKS)).toBeVisible();
    expect(server.socket.active).toBe(false);
    await server.answer(guest(ROOM));
    expect(button("Go back to the room")).toBeVisible();
    expect(reports(app)).toHaveLength(1);
  });

  it("stays in the game when the report fails, says why, and can be sent again", async () => {
    const app = await open();
    const { server } = app;
    await leaveAndReport(app);
    await server.reply(refused("server_error"));
    expect(screen.getByRole("alert")).toHaveTextContent("The server has a problem.");
    expect(server.names()).toEqual(["watch", "report"]);
    expect(screen.queryByText(THANKS)).toBeNull();
    await leaveAndReport(app);
    await server.reply();
    expect(server.names()).toEqual(["watch", "report", "report", "leave"]);
  });

  it("shows how the game is now when there is nothing to report any more", async () => {
    const app = await open();
    await leaveAndReport(app);
    await app.server.showRoom({ ...room, state: "ended" }, play(state, ["rival", { type: "surrender" }]));
    await app.server.reply(refused("not_available"));
    expect(screen.getByText("Ana gave up.")).toBeVisible();
    expect(app.server.names()).toEqual(["watch", "report"]);
  });
});

describe("from the alert", () => {
  it("opens the same dialog, with the reason", async () => {
    const [, room, state] = WITH_CHAT;
    const rude = { ...said("rival", "Idiot"), status: "may_be_offensive" } as const;
    const app = await openRoom(room, state, { game: { messages: [rude] } });
    const inAlert = within(within(screen.getByRole("log")).getByText("Idiot").closest("div")!);
    // It isn't read with the message.
    expect(inAlert.getByRole("button").closest("[aria-live]")).toHaveAttribute("aria-live", "off");
    await app.user.click(inAlert.getByRole("button", { name: "Leave and report" }));
    expect(screen.getByRole("dialog", { name: "Leave and report Ana?" })).toBeVisible();
    expect(reason("Offensive messages")).toBeChecked();
    await app.user.click(inDialog("Leave and report"));
    expect(reports(app)).toEqual([{ reason: "offensive" }]);
  });
});

describe.each(BOTH)("the end, in a game %s", (kind, room, state) => {
  const ENDED = { ...room, state: "ended", closesAt: 30 * 60_000 } as const;
  const LOST = play(state, ["player", { type: "surrender" }]);
  const NEXT = { ...room, state: "choosing", gameId: "game-2", rival: { ...ANA, name: "Ben" } } as const;
  const open = (end = LOST) => openRoom(ENDED, end);
  const reportAna = () => screen.queryByRole("button", { name: "Report Ana" });
  async function report({ user }: App): Promise<void> {
    await user.click(reportAna()!);
    await user.click(inDialog("Report"));
  }

  it("reports without changing the result, and only once", async () => {
    const app = await open();
    const { user, server } = app;
    await user.click(reportAna()!);
    const dialog = screen.getByRole("dialog", { name: "Report Ana?" });
    expect(dialog).toHaveTextContent(kind === "on a call" ? "We don't hear your call" : "We can read what Ana wrote");
    // It has already ended.
    expect(dialog).not.toHaveTextContent(/nobody wins|leave|playing/i);
    expect(inDialog("Cancel")).toHaveClass("bg-orange");
    await user.click(reason("Doesn't play fair"));
    await user.click(inDialog("Report"));
    expect(reports(app)).toEqual([{ reason: "unfair" }]);
    expect(isBlocked(reportAna()!)).toBe(true);
    await server.reply();
    await server.showRoom(ENDED, LOST);
    expect(reportAna()).toBeNull();
    const done = button("Reported");
    expect(done).toHaveFocus();
    expect(done.closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
    expect(isBlocked(done)).toBe(true);
    await user.click(done);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "You lose" })).toBeVisible();
    expect(server.names()).toEqual(["watch", "report"]);
    expect(button("Play again")).toBeVisible();
  });

  it("says why a report failed, and offers it again", async () => {
    const app = await open();
    await report(app);
    await app.server.reply(refused("server_error"));
    expect(screen.getByRole("alert")).toHaveTextContent("The server has a problem.");
    await report(app);
    await app.server.reply();
    expect(button("Reported")).toBeVisible();
  });

  it("is possible after the friend leaves, until somebody else joins", async () => {
    const { user, server } = await open();
    await server.showRoom({ ...ENDED, rival: null }, LOST);
    expect(reportAna()).toBeVisible();
    await user.click(reportAna()!);
    await server.showRoom(NEXT, friendGame());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(reportAna()).toBeNull();
    expect(screen.queryByRole("button", { name: "Report Ben" })).toBeNull();
    // Ben leaves too, and the server no longer has the former game.
    await server.showRoom({ ...WAITING, settings: room.settings });
    expect(reportAna()).toBeNull();
  });

  it("isn't offered when the room is gone", async () => {
    const { server } = await open();
    await server.close("room_closed");
    expect(reportAna()).toBeNull();
  });

  it("remembers a report when the person comes back because leaving failed", async () => {
    const app = await openRoom(room, state);
    const { user, server } = app;
    await leaveAndReport(app);
    await server.reply();
    await server.reply(refused("server_error"));
    await server.answer(guest(ROOM));
    await user.click(button("Go back to the room"));
    await server.open();
    await server.showRoom(ENDED, reported(state));
    await server.reply();
    expect(button("Reported")).toBeVisible();
    expect(reportAna()).toBeNull();
  });

  describe.each([
    {
      language: "en",
      title: "The game is over",
      toReported: "Ana reported you and left the game. We're sorry that it ended this way.",
      toReporter: "It ended without a winner.",
    },
    {
      language: "es",
      title: "La partida terminó",
      toReported: "Ana te reportó y salió de la partida. Lamentamos que haya terminado así.",
      toReporter: "Acabó sin ganador.",
    },
    {
      language: "pt",
      title: "O jogo terminou",
      toReported: "Ana denunciou você e saiu do jogo. Lamentamos que tenha terminado assim.",
      toReporter: "Acabou sem vencedor.",
    },
  ] as const)("after a report, in $language", ({ language, title, toReported, toReporter }) => {
    const byThem = play(state, ["rival", { type: "report" }]);
    /** All that the final screen says, without the button to report. */
    const words = () => screen.getByRole("main").textContent.replace(/Report Ana|Reportar a Ana|Denunciar Ana/, "");

    it("tells who was reported what happened and that we are sorry, and nothing else", async () => {
      const { server } = await openRoom(room, state, { language });
      await server.showRoom(ENDED, byThem);
      await server.showRoom({ ...ENDED, rival: null }, byThem);
      expect(screen.getByRole("heading", { level: 1, name: title })).toBeVisible();
      expect(screen.getByText(toReported)).toBeVisible();
      // No reason, nothing about what we can read, and it isn't a draw.
      const others = words().replace(toReported, "");
      expect(others).not.toMatch(/report|denunc|offens|ofens|fair|limpi|read|leer|ler |draw|empate/i);
    });

    it("tells who reported the same as always, also when they come back", async () => {
      await openRoom(ENDED, reported(state), { language });
      expect(screen.getByRole("heading", { level: 1, name: title })).toBeVisible();
      expect(screen.getByText(toReporter)).toBeVisible();
      expect(words()).not.toMatch(/report|denunc|sorry|lament/i);
    });
  });

  it.each([
    ["en", "Guest reported you and left the game."],
    ["es", "Invitado te reportó y salió de la partida."],
    ["pt", "Convidado denunciou você e saiu do jogo."],
  ] as const)("calls a friend without a name a guest in that text, in %s", async (language, text) => {
    await openRoom({ ...ENDED, rival: null }, play(state, ["rival", { type: "report" }]), { language });
    expect(screen.getByRole("main")).toHaveTextContent(text);
  });
});

it("is only possible with a friend", async () => {
  await openGame();
  expect(screen.queryByRole("button", { name: /report/i })).toBeNull();
});
