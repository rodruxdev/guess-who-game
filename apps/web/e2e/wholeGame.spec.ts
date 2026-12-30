import { expect } from "@playwright/test";
import { button, expectAccessible, test } from "./play";

// Without motion the board only draws when something changes, which is lighter for the computer.
test.use({ reducedMotion: "reduce" });

test("plays a whole game with the keyboard and starts another one", async ({ page }) => {
  const guess = button(page, "Make a guess");
  const yes = button(page, "Yes");
  const ending = page.getByRole("heading", { name: /^(You win|You lose|It's a draw)$/ });
  const dialog = page.getByRole("dialog", { name: "Make a guess" });
  await page.goto("./");
  await button(page, "Play against the simple rival").press("Enter");
  await button(page, "Choose for me").press("Enter");
  await button(page, "Play with this character").press("Enter");

  // Nobody knows how it will end. The player guesses a different card each turn, so it takes 24
  // turns at most, and a "yes" to everything soon makes the rival guess too.
  let guesses = 0;
  await expect(guess.or(yes)).toBeVisible();
  while (!(await ending.isVisible())) {
    if (await yes.isVisible()) {
      await yes.press("Enter");
      await expect(yes).toBeHidden();
    } else {
      await guess.press("Enter");
      await dialog.getByRole("radio").nth(guesses).press("Space");
      if (guesses === 0) await expectAccessible(page);
      guesses++;
      await dialog.getByRole("button", { name: /^Guess / }).press("Enter");
      // Until the server ends the turn, or the game.
      await expect(guess).toBeHidden();
    }
    await expect(guess.or(yes).or(ending)).toBeVisible();
  }

  await expectAccessible(page);
  await expect(page.getByRole("figure", { name: "The rival's character" })).toBeVisible();
  const history = page.getByRole("list", { name: "Questions and guesses" });
  await expect(history.getByText("You guessed", { exact: true })).toHaveCount(guesses);
  await button(page, "Play again").press("Enter");
  await expect(page.getByRole("heading", { name: "Choose your character" })).toBeFocused();
});
