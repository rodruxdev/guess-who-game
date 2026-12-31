import { expect } from "@playwright/test";
import {
  answerField,
  answerUntilMyTurn,
  askSomething,
  button,
  expect3DBoard,
  expectAccessible,
  lowerCard,
  pressCard,
  test,
} from "./play";

test("plays a full turn on the 3D board with the mouse", async ({ page }) => {
  await page.goto("./");
  await expect(button(page, "Play against the simple rival")).toBeVisible();
  await expectAccessible(page);
  await button(page, "Play against the simple rival").click();

  await expect3DBoard(page);
  await expectAccessible(page);
  const mine = await pressCard(page, "click", "End", "ArrowUp");
  await expect(page.getByRole("main").getByText(mine, { exact: true })).toBeVisible();
  await button(page, "Play with this character").click();

  await answerUntilMyTurn(page);
  await askSomething(page);
  await expectAccessible(page);
  await button(page, "Accept answer").click();
  await lowerCard(page, "click");
  await expect(page.getByText("You: 23 up")).toBeVisible();
  await button(page, "End turn").click();

  await expect(answerField(page)).toBeVisible();
  await answerUntilMyTurn(page);
});
