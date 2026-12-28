import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_MESSAGE_LENGTH } from "@whox-that/core/game";
import type { RivalContext } from "@whox-that/core/rival";
import { CAST } from "@whox-that/core/rival/testing";
import { adapterFor } from "../session/testing";
import { button, card, hiddenIn, MINE, openGame, plainRival, send, someoneElse } from "./testing";

afterEach(() => vi.unstubAllGlobals());

const status = () => screen.getByRole("status");
const chat = () => screen.getByRole("log");

describe("a full turn", () => {
  it("goes from the question to the rival's turn and back", async () => {
    const { user } = await openGame();
    expect(status()).toHaveTextContent("Your turn");
    await send(user, "Your question", "Is it female?");
    expect(within(chat()).getByText("Is it female?")).toBeVisible();
    expect(await within(chat()).findByText("Yes, that fits.")).toBeVisible();
    expect(status()).toHaveTextContent("Read the answer");

    await user.click(button("Accept answer"));
    expect(status()).toHaveTextContent("Lower the cards that don't fit");
    await user.click(await card("ExtraC"));
    expect(await card("ExtraC")).toHaveAccessibleName("ExtraC, down");
    await user.click(await card("ExtraC"));
    expect(await card("ExtraC")).toHaveAccessibleName("ExtraC, up");
    await user.click(button("End turn"));

    expect(await within(chat()).findByText("Is your character bald?")).toBeVisible();
    expect(status()).toHaveTextContent("Rival's turn");
    await send(user, "Your answer", "Yes, completely");
    expect(await within(chat()).findByText("The rival lowered 1 card. It has 23 cards up.")).toBeVisible();
    await waitFor(() => expect(status()).toHaveTextContent("Your turn"));
  });

  it("can end the turn without writing in the chat", async () => {
    const { user } = await openGame();
    await user.click(button("End turn"));
    expect(await within(chat()).findByText("Is your character bald?")).toBeVisible();
    expect(status()).toHaveTextContent("Rival's turn");
  });

  it("can end the turn instead of accepting the answer", async () => {
    const { user } = await openGame();
    await send(user, "Your question", "Is it female?");
    await screen.findByRole("button", { name: "Accept answer" });
    await user.click(button("End turn"));
    expect(await within(chat()).findByText("Is your character bald?")).toBeVisible();
  });

  it.each(["before", "after"])("can guess %s accepting the answer, and a wrong guess ends the turn", async (when) => {
    const { user, storage } = await openGame();
    await send(user, "Your question", "Is it female?");
    const accept = await screen.findByRole("button", { name: "Accept answer" });
    if (when === "after") await user.click(accept);
    await user.click(button("Make a guess"));
    const wrong = someoneElse(storage).name;
    await user.click(screen.getByRole("radio", { name: new RegExp(`^${wrong}`) }));
    await user.click(button(`Guess ${wrong}`));
    expect(await within(chat()).findByText("Is your character bald?")).toBeVisible();
    expect(status()).toHaveTextContent("Rival's turn");
  });

  it("shows that the rival is typing and closes the field meanwhile", async () => {
    const { user } = await openGame({ rival: plainRival({ answer: () => new Promise(() => {}) }) });
    await send(user, "Your question", "Is it female?");
    expect(screen.getByText("The rival is typing")).toBeInTheDocument();
    expect(status()).toHaveTextContent("The rival is reading your question.");
    expect(screen.getByRole("textbox")).toHaveAttribute("readonly");
    expect(screen.getByRole("textbox")).toHaveAttribute("placeholder", "Wait for the answer");
  });

  it("keeps the focus in the chat while the rival thinks", async () => {
    const playTurn = () => new Promise(() => {});
    const { user } = await openGame({ rival: plainRival({ playTurn }) });
    await send(user, "Your question", "Is it female?");
    await user.click(await screen.findByRole("button", { name: "Accept answer" }));
    await user.click(button("End turn"));
    expect(status()).toHaveTextContent("The rival is choosing what to do.");
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveFocus();
  });

  it("asks for a better answer twice, with the count, and then moves on", async () => {
    const { user } = await openGame();
    await send(user, "Your question", "Is it female?");
    await user.click(await screen.findByRole("button", { name: "Ask for a better answer (2 left)" }));
    await user.click(await screen.findByRole("button", { name: "Ask for a better answer (1 left)" }));
    expect(await screen.findByRole("button", { name: "End turn" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Accept answer" })).toBeNull();
  });

  it("adds a line with Shift+Enter and ignores empty messages", async () => {
    const { user, session } = await openGame();
    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.type(field, "  {Enter}");
    expect(session.getSnapshot().view?.history).toEqual([]);
    await user.clear(field);
    await user.type(field, "One{Shift>}{Enter}{/Shift}two");
    expect(field).toHaveValue("One\ntwo");
  });

  it("stops the typing at the limit of the rules", async () => {
    const { user } = await openGame();
    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.click(field);
    await user.paste("a".repeat(MAX_MESSAGE_LENGTH + 5));
    expect(field).toHaveValue("a".repeat(MAX_MESSAGE_LENGTH));
  });

  it("says when a message is too long, and keeps it to edit", async () => {
    const { user } = await openGame();
    const field = screen.getByRole("textbox", { name: "Your question" });
    const text = "a".repeat(MAX_MESSAGE_LENGTH + 1);
    // Some keyboards on phones go past the limit of the field.
    fireEvent.change(field, { target: { value: text } });
    await user.type(field, "{Enter}");
    expect(field).toHaveAccessibleDescription("That message is too long. Make it shorter.");
    expect(field).toHaveValue(text);
  });
});

describe("answering", () => {
  it("offers yes, no, I don't know and a clearer question", async () => {
    const { user, session } = await openGame({ first: "rival" });
    await screen.findByText("Is your character bald?");
    await user.click(button("Ask for a clearer question (2 left)"));
    await user.click(await screen.findByRole("button", { name: "Ask for a clearer question (1 left)" }));
    await waitFor(() => expect(button("I don't know")).toBeVisible());
    await user.click(button("I don't know"));
    await waitFor(() => expect(session.getSnapshot().view?.own.unknownCount).toBe(1));
    await user.click(await screen.findByRole("button", { name: "No" }));
    expect(session.getSnapshot().view?.history.at(-1)).toMatchObject({ answers: ["No"] });
  });

  it("doesn't send an answer that names the own character, and keeps it to edit", async () => {
    const { user } = await openGame({ first: "rival" });
    await screen.findByText("Is your character bald?");
    await send(user, "Your answer", "I am Mira");
    const field = screen.getByRole("textbox", { name: "Your answer" });
    expect(field).toHaveAccessibleDescription("Don't name your character. Describe it another way.");
    expect(field).toBeInvalid();
    expect(field).toHaveValue("I am Mira");
  });

  it("says when the rival wants a clearer answer", async () => {
    const playTurn = vi.fn((context: RivalContext) => plainRival().playTurn(context));
    const { user } = await openGame({ first: "rival", rival: plainRival({ playTurn }) });
    await screen.findByText("Is your character bald?");
    playTurn.mockResolvedValueOnce({ type: "requestBetter", text: "Yes or no?" });
    await send(user, "Your answer", "Maybe");
    expect(await screen.findByText("Yes or no?")).toBeVisible();
    expect(status()).toHaveTextContent("The rival wants a clearer answer.");
  });
});

describe("guessing", () => {
  it("asks to confirm when a question names a character, and keeps the text if not", async () => {
    const { user, storage, session } = await openGame();
    const other = someoneElse(storage);
    await send(user, "Your question", `Is it ${other.name}?`);
    await user.click(
      within(screen.getByRole("dialog", { name: `Is it ${other.name}?` })).getByRole("button", { name: "Keep asking" }),
    );
    const field = screen.getByRole("textbox", { name: "Your question" });
    expect(field).toHaveValue(`Is it ${other.name}?`);
    expect(session.getSnapshot().view?.history).toEqual([]);
    await user.type(field, "{Enter}");
    await user.click(button(`Guess ${other.name}`));
    expect(within(chat()).getByText(`You guessed ${other.name}. It's someone else.`)).toBeVisible();
    expect(await screen.findByText("Is your character bald?")).toBeVisible();
  });

  it("chooses between several named characters", async () => {
    const { user } = await openGame();
    await send(user, "Your question", "Is it ExtraC or ExtraD?");
    const dialog = screen.getByRole("dialog", { name: "Make a guess" });
    expect(within(dialog).getAllByRole("radio")).toHaveLength(2);
    expect(within(dialog).getByRole("button", { name: "Make a guess" })).toBeDisabled();
  });

  it("wins with the right character and shows both and the history", async () => {
    const { user, storage } = await openGame();
    const hidden = hiddenIn(storage);
    await send(user, "Your question", "Is it female?");
    await user.click(await screen.findByRole("button", { name: "Accept answer" }));
    await user.click(button("End turn"));
    await screen.findByText("Is your character bald?");
    await user.click(button("Yes"));
    await user.click(await screen.findByRole("button", { name: "Make a guess" }));
    const dialog = screen.getByRole("dialog", { name: "Make a guess" });
    await user.click(within(dialog).getByRole("radio", { name: new RegExp(`^${hidden.name}`) }));
    await user.click(within(dialog).getByRole("button", { name: `Guess ${hidden.name}` }));

    const heading = await screen.findByRole("heading", { name: "You win" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByRole("figure", { name: "The rival's character" })).toHaveTextContent(hidden.name);
    expect(screen.getByRole("figure", { name: "Your character" })).toHaveTextContent(MINE.name);
    const history = screen.getByRole("list", { name: "Questions and guesses" });
    expect(history).toHaveTextContent("Is it female?");
    // Mira has hair, so "Yes" was wrong.
    expect(await within(history).findByText("This answer didn't match your character")).toBeVisible();

    await user.click(button("Play again"));
    expect(await screen.findByRole("heading", { name: "Choose your character" })).toBeVisible();
    expect(button("Play with this character")).toBeDisabled();
  });

  it("loses when the rival guesses right", async () => {
    const playTurn = () => Promise.resolve({ type: "guess", character: MINE.id });
    const { user } = await openGame({ first: "rival", rival: plainRival({ playTurn }) });
    expect(await screen.findByRole("heading", { name: "You lose" })).toBeVisible();
    expect(screen.getByText("The rival found your character first.")).toBeVisible();
    await user.click(button("Home"));
    expect(button(/Play against the AI/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Continue game" })).toBeNull();
  });

  it("offers the last card up as the guess", async () => {
    const { user, session } = await openGame();
    await send(user, "Your question", "Is it female?");
    await user.click(await screen.findByRole("button", { name: "Accept answer" }));
    for (const { name } of CAST.slice(1)) await user.click(await card(name));
    expect(session.getSnapshot().view?.own.upCount).toBe(1);
    await user.click(button(`Guess ${MINE.name}`));
    expect(screen.getByRole("dialog", { name: `Is it ${MINE.name}?` })).toBeVisible();
  });
});

describe("not knowing", () => {
  const answerUnknown = async (user: Awaited<ReturnType<typeof openGame>>["user"], times: number) => {
    for (let i = 0; i < times; i++) {
      await waitFor(() => expect(button("I don't know")).toBeVisible());
      await user.click(button("I don't know"));
    }
  };

  it("offers to surrender after 5, asks first and gives the win to the rival", async () => {
    const { user } = await openGame({ first: "rival" });
    await answerUnknown(user, 4);
    expect(screen.queryByRole("button", { name: "Surrender" })).toBeNull();
    await answerUnknown(user, 1);
    await user.click(await screen.findByRole("button", { name: "Surrender" }));
    await user.click(button("Yes, surrender"));
    expect(await screen.findByRole("heading", { name: "You lose" })).toBeVisible();
    expect(screen.getByText("You surrendered.")).toBeVisible();
  });

  it("ends in a draw after 10", async () => {
    const { user } = await openGame({ first: "rival" });
    await answerUnknown(user, 10);
    expect(await screen.findByRole("heading", { name: "It's a draw" })).toBeVisible();
    expect(screen.getByText('You answered "I don\'t know" 10 times.')).toBeVisible();
  });
});

describe("when something fails", () => {
  it("lets the player retry the rival without losing the question", async () => {
    const answer = vi
      .fn(() => Promise.resolve({ type: "answer", text: "Yes, that fits." }))
      .mockRejectedValueOnce(new Error("503"));
    const { user } = await openGame({ rival: plainRival({ answer }) });
    await send(user, "Your question", "Is it female?");
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(status()).toHaveTextContent("The rival didn't respond. Nothing was lost.");
    await user.click(retry);
    expect(await within(chat()).findByText("Yes, that fits.")).toBeVisible();
    expect(within(chat()).getAllByText("Is it female?")).toHaveLength(1);
  });

  it("offers the same retry when the rival takes too long", async () => {
    const answer = vi
      .fn<() => Promise<unknown>>(() => Promise.resolve({ type: "answer", text: "Yes, that fits." }))
      .mockReturnValueOnce(new Promise(() => {}));
    const { user } = await openGame({ rival: plainRival({ answer }), rivalTimeLimitMs: 30 });
    await send(user, "Your question", "Is it female?");
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await within(chat()).findByText("Yes, that fits.")).toBeVisible();
  });

  it("plays with name cards when no picture arrives", async () => {
    const adapter = adapterFor(CAST, { resolvePictures: () => Promise.reject(new Error("offline")) });
    await openGame({ adapter });
    expect(await card("ExtraC")).toHaveTextContent("ExtraC");
    expect(document.querySelector("img")).toBeNull();
  });
});

describe("dialogs that can lose something", () => {
  /** The first button gets the focus, and only one is in the main color. */
  const expectSafe = (safe: string, risky: string) => {
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: safe })).toHaveFocus();
    expect(dialog.getByRole("button", { name: safe })).toHaveClass("bg-orange");
    expect(dialog.getByRole("button", { name: risky })).not.toHaveClass("bg-orange");
  };

  it("make the safe choice the main one", async () => {
    const { user } = await openGame({ first: "rival" });
    for (let i = 0; i < 5; i++) {
      await waitFor(() => expect(button("I don't know")).toBeVisible());
      await user.click(button("I don't know"));
    }
    await user.click(await screen.findByRole("button", { name: "Surrender" }));
    expectSafe("Keep playing", "Yes, surrender");
    await user.click(button("Keep playing"));
    await user.click(button("Leave"));
    expectSafe("Keep playing", "Leave");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Leave" }));
    await user.click(button(/Play against the AI/));
    expectSafe("Cancel", "Delete it and start");
  });
});

describe("leaving", () => {
  it("asks first, then offers to continue", async () => {
    const { user } = await openGame();
    await user.click(button("Leave"));
    await user.click(button("Keep playing"));
    expect(status()).toHaveTextContent("Your turn");
    await user.click(button("Leave"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Leave" }));
    await user.click(button("Continue game"));
    expect(status()).toHaveTextContent("Your turn");
  });
});

describe("the rival's hidden character", () => {
  it("can't be told from the page before the end", async () => {
    const { user, storage } = await openGame();
    const hidden = hiddenIn(storage);
    const expectNoTrace = () => {
      const page = document.documentElement.outerHTML;
      const uses = (name: string) => page.split(name).length;
      const others = CAST.filter(({ id }) => id !== hidden.id && id !== MINE.id);
      const counts = others.map(({ name }) => [name, uses(name)]);
      expect(counts).toEqual(others.map(({ name }) => [name, uses(hidden.name)]));
      expect(page).not.toContain(hidden.id);
    };
    expectNoTrace();
    await send(user, "Your question", "Is it female?");
    await screen.findByRole("button", { name: "Accept answer" });
    expectNoTrace();
    await user.click(button("Accept answer"));
    await user.click(button("End turn"));
    await screen.findByText("Is your character bald?");
    expectNoTrace();
    await user.click(button("Yes"));
    await user.click(await screen.findByRole("button", { name: "Make a guess" }));
    expectNoTrace();
  });
});
