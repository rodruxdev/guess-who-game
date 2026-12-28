import { devices, expect } from "@playwright/test";
import {
  answerUntilMyTurn,
  askSomething,
  boardOf,
  button,
  chatOf,
  expect3DBoard,
  expectAccessible,
  lowerCard,
  test,
} from "./play";

// Without motion the board only draws when something changes, which is lighter for the computer.
test.use({ ...devices["Pixel 7"], reducedMotion: "reduce" });

test("plays on a phone and goes on after a reload", async ({ page }) => {
  const chat = chatOf(page);
  const openChat = button(page, /^(Ask a question|Answer the rival|Open the chat|Read the answer)/);
  const cardsUp = page.getByText("You: 23 up").filter({ visible: true });
  await page.goto("./");
  await button(page, "Play against the AI").tap();
  await button(page, "Choose for me").tap();
  await button(page, "Play with this character").tap();

  await expect(openChat).toBeVisible();
  await expect(chat).toBeHidden();
  await expect3DBoard(page);
  const screen = { x: 0, y: 0, ...page.viewportSize()! };
  const board = await boardOf(page).boundingBox();
  expect(board?.width).toBe(screen.width);
  expect(board?.height).toBeGreaterThan(screen.height * 0.7);

  await openChat.tap();
  await expect(chat).toBeVisible();
  expect(await chat.boundingBox()).toEqual(screen);
  await answerUntilMyTurn(page);
  await askSomething(page);
  await expectAccessible(page);
  await button(page, "Close").tap();
  await expect(chat).toBeHidden();
  await lowerCard(page, "tap");
  await expect(cardsUp).toBeVisible();

  await page.reload();
  await button(page, "Continue game").tap();
  await expect(cardsUp).toBeVisible();
  await openChat.tap();
  await expect(chat.getByText("Is your character human?")).toBeVisible();
  await button(page, "Accept answer").tap();
  await expect(chat).toBeHidden();
  await button(page, "End turn").tap();
  await openChat.tap();
  await answerUntilMyTurn(page);
});
