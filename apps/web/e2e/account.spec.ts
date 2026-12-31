import { expect, type Page } from "@playwright/test";
import { startEmailServer } from "./email";
import { button, expectAccessible, test } from "./play";

// Two tabs draw the board, so they are small, and without motion it only draws when something changes.
test.use({ viewport: { width: 840, height: 560 }, contextOptions: { reducedMotion: "reduce" } });

async function leaveGame(page: Page): Promise<void> {
  await button(page, "Leave").click();
  await page.getByRole("dialog").getByRole("button", { name: "Leave" }).click();
}

test("a guest signs in with the link of an email, goes on with the game, and signs out", async ({ page, context }) => {
  const emails = await startEmailServer();
  await page.goto("./");
  const home = page.url();
  await button(page, "Play against the simple rival").click();
  await button(page, "Choose for me").click();
  await button(page, "Play with this character").click();
  await leaveGame(page);

  await button(page, "Sign in").click();
  await expect(page.getByRole("textbox", { name: "Your email" })).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.type("ana@example.com");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Look at your email" })).toBeVisible();
  await expectAccessible(page);

  // The tab of the link plays at once, and the first one stops.
  const newTab = await context.newPage();
  await newTab.goto(emails.lastLink());
  emails.close();
  await expect(newTab.getByText("You are signed in.")).toBeVisible();
  expect(newTab.url()).toBe(home);
  await expect(page.getByRole("heading", { name: "The game is open in another tab" })).toBeVisible();
  await button(newTab, "Continue game").click();
  await expect(newTab.getByRole("heading", { name: "Your game against the simple rival" })).toBeAttached();
  await leaveGame(newTab);

  await button(newTab, "Your account").click();
  await expect(newTab.getByRole("table", { name: "Your results" })).toBeVisible();
  await expectAccessible(newTab);
  await button(newTab, "Sign out").click();
  await expect(newTab.getByText("You signed out.")).toBeVisible();
  await expect(button(newTab, "Sign in")).toBeVisible();
  await expect(button(newTab, "Continue game")).toHaveCount(0);
});
