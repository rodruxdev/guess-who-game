import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyAction, type GameState, type PlayerAction } from "@whox-that/core/game";
import type { ChatMessage } from "@whox-that/core/protocol";
import { play } from "@whox-that/core/rival/testing";
import { button, friendStarted, isBlocked, openRoom, refused, rejected, said, send } from "./testing";

afterEach(() => vi.unstubAllGlobals());

const PLAYING = { state: "playing" } as const;
const RUDE = "Is it an idiot?";
const MY_TURN = friendStarted({ timerMinutes: 1 });
const ASKED = play(MY_TURN, ["player", { type: "ask", text: RUDE }]);
const THEY_ASK = play(MY_TURN, ["player", { type: "endTurn" }], ["rival", { type: "ask", text: "Is it bald?" }]);
/** The server goes on without who should act. */
function timeOver(state: GameState): GameState {
  const result = applyAction(state, "player", { type: "tick" }, { now: state.deadline! });
  if (!result.ok) throw new Error(result.rejection.code);
  return result.state;
}

type App = Awaited<ReturnType<typeof openRoom>>;
const openGame = (state: GameState, options?: Parameters<typeof openRoom>[2]) => openRoom(PLAYING, state, options);
const dialog = () => screen.queryByRole("dialog");
const inDialog = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name });
const field = (name = "Your question") => screen.getByRole("textbox", { name });
const acts = ({ server }: App) => server.socket.sent.flatMap(({ name, data }) => (name === "act" ? [data] : []));
/** The person writes something, and the server warns them. */
async function openWarned(state = MY_TURN, name = "Your question") {
  const app = await openGame(state);
  await send(app.user, name, RUDE);
  await app.server.reply(refused("may_be_offensive"));
  return app;
}

describe("the warning, for who writes", () => {
  const ASK: PlayerAction = { type: "ask", text: RUDE };
  const ANSWER: PlayerAction = { type: "answer", text: RUDE };

  it("says what the friend will see, and the safe choice goes first", async () => {
    const app = await openWarned();
    expect(screen.getByRole("dialog", { name: "This message may be offensive" })).toHaveTextContent(
      "You can change it, or send it anyway. Ana will see a warning.",
    );
    expect(inDialog("Change it")).toHaveFocus();
    expect(inDialog("Change it")).toHaveClass("bg-orange");
    expect(inDialog("Send it anyway")).not.toHaveClass("bg-orange");
    // It was sent without a mark, and nothing else says that it was refused.
    expect(acts(app)).toEqual([{ action: ASK }]);
    expect(screen.queryByRole("alert")).toBeEmptyDOMElement();
  });

  it.each<[string, GameState, string, (user: App["user"]) => Promise<void>]>([
    ["a question", MY_TURN, "Your question", (user) => user.click(inDialog("Change it"))],
    ["an answer", THEY_ASK, "Your answer", (user) => user.click(inDialog("Change it"))],
    ["Escape", MY_TURN, "Your question", (user) => user.keyboard("{Escape}")],
  ])("goes back to the text to change it: %s", async (_, state, name, change) => {
    const app = await openGame(state);
    await app.user.type(field(name), RUDE);
    // Then the button has the focus, and not the field.
    await app.user.click(button("Send"));
    await app.server.reply(refused("may_be_offensive"));
    await change(app.user);
    expect(dialog()).toBeNull();
    expect(field(name)).toHaveValue(RUDE);
    expect(field(name)).toHaveFocus();
    expect(acts(app)).toHaveLength(1);
    await app.user.keyboard("{Backspace}!{Enter}");
    expect(acts(app).at(-1)).toMatchObject({ action: { text: "Is it an idiot!" } });
    expect(acts(app).at(-1)).not.toHaveProperty("sendAnyway");
  });

  it.each([
    ["a question", MY_TURN, "Your question", ASK, ASKED],
    ["an answer", THEY_ASK, "Your answer", ANSWER, play(THEY_ASK, ["player", ANSWER])],
  ] as const)("repeats the same action to send it anyway: %s", async (_, state, name, action, next) => {
    const app = await openWarned(state, name);
    await app.user.click(inDialog("Send it anyway"));
    expect(dialog()).toBeNull();
    expect(acts(app)).toEqual([{ action }, { action, sendAnyway: true }]);
    expect(field(name)).toHaveValue(RUDE);
    await app.server.reply();
    expect(field(name)).toHaveValue("");
    await app.server.showRoom(PLAYING, next);
    // The mark is only for that text.
    expect(acts(app)).toHaveLength(2);
  });

  it("keeps what the person went on writing meanwhile", async () => {
    const app = await openGame(MY_TURN);
    await send(app.user, "Your question", RUDE);
    await app.user.type(field(), " Or not?");
    await app.server.reply(refused("may_be_offensive"));
    await app.user.click(inDialog("Send it anyway"));
    expect(acts(app).at(-1)).toEqual({ action: ASK, sendAnyway: true });
    await app.server.reply();
    expect(field()).toHaveValue(`${RUDE} Or not?`);
  });

  it.each([
    [refused("server_error"), "The server has a problem. Try again in a moment."],
    [rejected("not_your_turn"), "The game has already moved on."],
  ])("keeps the text when it can't be sent anyway: %j", async (reply, text) => {
    const { user, server } = await openWarned();
    await user.click(inDialog("Send it anyway"));
    await server.reply(reply);
    expect(dialog()).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(field()).toHaveValue(RUDE);
  });

  it("waits for the connection", async () => {
    const app = await openWarned();
    await app.server.lose();
    expect(within(dialog()!).getByText("There is no connection. Trying again…")).toBeVisible();
    expect(isBlocked(inDialog("Send it anyway"))).toBe(true);
    await app.user.click(inDialog("Send it anyway"));
    expect(acts(app)).toHaveLength(1);
    await app.server.open();
    await app.server.showRoom(PLAYING, MY_TURN);
    await app.server.reply();
    await app.user.click(inDialog("Send it anyway"));
    expect(acts(app)).toHaveLength(2);
  });

  it("opens the chat of a small screen if it was closed meanwhile", async () => {
    const { user, server } = await openGame(MY_TURN, { small: true });
    await user.click(button("Ask a question"));
    await send(user, "Your question", RUDE);
    await user.click(button("Close"));
    await server.reply(refused("may_be_offensive"));
    await user.click(inDialog("Change it"));
    expect(screen.getByRole("log")).toBeVisible();
    expect(field()).toHaveFocus();
  });
});

describe("the game moves on while the warning is there", () => {
  const MOVED_ON = "The game has already moved on.";
  const NEXT = timeOver(MY_TURN);

  it("closes it, says why, and keeps the text for the next turn", async () => {
    const { server } = await openWarned();
    const moveCard = ["rival", { type: "setCard", position: 0, down: true }] as const;
    // It changes nothing here.
    await server.showRoom(PLAYING, play(MY_TURN, moveCard));
    expect(dialog()).toBeVisible();
    await server.showRoom(PLAYING, NEXT);
    expect(dialog()).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(MOVED_ON);
    expect(screen.getByRole("log")).toHaveTextContent("Your time is over.");
    await server.showRoom(PLAYING, play(NEXT, moveCard));
    expect(screen.getByRole("alert")).toHaveTextContent(MOVED_ON);
    await server.showRoom(PLAYING, play(NEXT, ["rival", { type: "endTurn" }]));
    // Now it can be sent again.
    expect(field()).toHaveValue(RUDE);
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });

  it("doesn't open it if the time was over before it arrived", async () => {
    const { user, server } = await openGame(MY_TURN);
    await send(user, "Your question", RUDE);
    await server.showRoom(PLAYING, NEXT);
    await server.reply(refused("may_be_offensive"));
    expect(dialog()).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(MOVED_ON);
  });

  it("shows the end if the friend gives up", async () => {
    const { server } = await openWarned();
    await server.showRoom({ state: "ended" }, play(MY_TURN, ["rival", { type: "surrender" }]));
    expect(dialog()).toBeNull();
    expect(screen.getByText("Ana gave up.")).toBeVisible();
  });
});

describe("the mark, in the chat", () => {
  const marked = (role: "player" | "rival"): ChatMessage => ({ ...said(role, RUDE), status: "may_be_offensive" }) as ChatMessage;
  const ALERT = "This may be offensive. If you want, you can leave and report it.";
  const SENT = "Sent with a warning";
  /** The whole message, as it is read. */
  const messageWith = (text: string) => within(screen.getByRole("log")).getByText(text).closest("div")!;

  it("is an alert for who receives it, next to the text and not only with a color", async () => {
    await openGame(THEY_ASK, { game: { messages: [said("rival", "Hello"), marked("rival")] } });
    const message = messageWith(RUDE);
    expect(message).toBeVisible();
    expect(message).toHaveTextContent(`Ana: ${RUDE}${ALERT}`);
    expect(message.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(within(message).getByText(ALERT).closest("[aria-live], [aria-hidden]")).toBe(screen.getByRole("log"));
    expect(messageWith("Hello")).not.toHaveTextContent(ALERT);
    expect(screen.queryByText(SENT)).toBeNull();
  });

  it("only says to who wrote it that it was sent with a warning", async () => {
    await openGame(ASKED, { game: { messages: [said("player", "Hello"), marked("player")] } });
    expect(messageWith(RUDE)).toHaveTextContent(new RegExp(`${SENT}$`));
    expect(messageWith("Hello")).not.toHaveTextContent(SENT);
    expect(screen.queryByText(ALERT)).toBeNull();
  });

  it("is heard on a small screen while the chat is closed", async () => {
    const { server } = await openGame(MY_TURN, { small: true });
    await server.showRoom(PLAYING, THEY_ASK, { messages: [marked("rival")] });
    const heard = screen.getAllByText(new RegExp(ALERT)).filter((element) => !element.closest("[role=log]"));
    expect(heard).toHaveLength(1);
    expect(heard[0]!.closest("[aria-live=polite]")).toHaveTextContent(`${RUDE} ${ALERT}`);
  });
});
