import { expect, type Page } from "@playwright/test";
import { boardOf, button, expectAccessible, test } from "./play";

// The board is drawn twice, so both windows are small, and without motion it only draws when something changes.
test.use({
  viewport: { width: 840, height: 560 },
  contextOptions: { reducedMotion: "reduce" },
  permissions: ["clipboard-read", "clipboard-write"],
});

/** Chooses the first card, and tells its name. */
async function choose(page: Page): Promise<string> {
  const card = boardOf(page).getByRole("button").first();
  await card.press("Enter");
  const label = await card.getAttribute("aria-label");
  await button(page, "Play with this character").click();
  await expect(page.getByRole("heading", { name: "Your character" })).toBeVisible();
  return label!.replace(/, up$/, "");
}

test("two friends play a whole game in a room, and choose again", async ({ page: anaPage, friendPage: benPage }) => {
  await anaPage.goto("./");
  await button(anaPage, "Play with a friend").click();
  await expectAccessible(anaPage);
  const nickname = (page: Page) => page.getByRole("textbox", { name: "Your nickname (optional)" });
  await nickname(anaPage).fill("Ana");
  await nickname(anaPage).press("Enter");
  await button(anaPage, "Copy the link").click();
  await expect(anaPage.getByText("The link was copied.")).toBeVisible();
  await expectAccessible(anaPage);

  await benPage.goto(await anaPage.evaluate(() => navigator.clipboard.readText()));
  await expectAccessible(benPage);
  await nickname(benPage).fill("Ben");
  await nickname(benPage).press("Enter");
  await expect(anaPage.getByText("Ben joined.")).toBeVisible();
  const ana = { page: anaPage, name: "Ana", character: await choose(anaPage) };
  await expect(anaPage.getByText("Ben is choosing.")).toBeVisible();
  const ben = { page: benPage, name: "Ben", character: await choose(benPage) };
  await expect(benPage.getByText("Ana has to start the game.")).toBeVisible();
  await expectAccessible(anaPage);
  await button(anaPage, "Start the game").click();

  // The server chooses who has the first turn.
  const turn = anaPage.getByRole("status").filter({ hasText: /turn/ });
  await expect(turn).toBeVisible();
  const [first, second] = (await turn.innerText()).toLowerCase().includes("your turn") ? [ana, ben] : [ben, ana];
  await first.page.getByRole("textbox", { name: "Your question" }).fill("Is it a child?");
  await button(first.page, "Send").click();
  await expect(second.page.getByText("Is it a child?")).toBeVisible();
  await button(second.page, "Yes").click();
  await button(first.page, "Accept answer").click();
  await boardOf(first.page).getByRole("button").last().press("Enter");
  await expect(second.page.getByText(`${first.name}: 23 up`)).toBeVisible();
  await expectAccessible(second.page);

  await button(first.page, "Make a guess").click();
  await first.page.getByRole("radio", { name: second.character }).press("Space");
  await button(first.page, `Guess ${second.character}`).click();
  await expect(first.page.getByText(`You found ${second.name}'s character.`)).toBeVisible();
  await expect(second.page.getByText(`${first.name} found your character first.`)).toBeVisible();
  await expect(second.page.getByRole("figure", { name: `${first.name}'s character` })).toContainText(first.character);

  await button(first.page, "Play again").click();
  await expect(second.page.getByText(`${first.name} wants to play again.`)).toBeVisible();
  await expectAccessible(second.page);
  await button(second.page, "Play again").click();
  for (const { page } of [ana, ben]) {
    await expect(page.getByRole("heading", { name: "Choose your character" })).toBeVisible();
  }
});
