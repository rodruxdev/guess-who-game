import { expect, type Page } from "@playwright/test";
import { button, expectAccessible, test } from "./play";

// The board is drawn twice, so both windows are small, and without motion it only draws when something changes.
test.use({
  viewport: { width: 840, height: 560 },
  contextOptions: { reducedMotion: "reduce" },
  permissions: ["clipboard-read", "clipboard-write"],
});

const ENGLISH = {
  name: "Dolphin",
  board: "Board",
  confirm: "Play with this character",
  yourCharacter: "Your character",
  question: "Is your character human?",
  answers: ["Yes", "No", "I don't know"],
  answered: 'Penguin answered "Yes". Lower the cards that don\'t fit.',
  lowered: "Penguin: 23 up",
  guess: "Make a guess",
  confirmGuess: "Guess ",
  won: "You found Penguin's character.",
  lost: "Penguin found your character first.",
  theirCharacter: "Penguin's character",
  entry: "Penguin askedIs your character human?Answer: Yes",
  again: "Play again",
  wantsAgain: "Penguin wants to play again.",
  choose: "Choose your character",
};
/** The same words for the other person. Each one sees the nickname of the friend in their own language. */
const SPANISH: typeof ENGLISH = {
  name: "Pingüino",
  board: "Tablero",
  confirm: "Jugar con este personaje",
  yourCharacter: "Tu personaje",
  question: "¿Tu personaje es un ser humano?",
  answers: ["Sí", "No", "No lo sé"],
  answered: "Delfín respondió «Sí». Baja las cartas que no encajan.",
  lowered: "Delfín: 23 en pie",
  guess: "Adivinar",
  confirmGuess: "Adivinar: ",
  won: "Descubriste el personaje de Delfín.",
  lost: "Delfín descubrió tu personaje primero.",
  theirCharacter: "El personaje de Delfín",
  entry: "Delfín preguntó¿Tu personaje es un ser humano?Respuesta: Sí",
  again: "Jugar otra vez",
  wantsAgain: "Delfín quiere jugar otra vez.",
  choose: "Elige tu personaje",
};

const boardOf = (page: Page, { board }: typeof ENGLISH) => page.getByRole("region", { name: board });

/** Chooses the first card, and tells its name. */
async function choose(page: Page, words: typeof ENGLISH): Promise<string> {
  const card = boardOf(page, words).getByRole("button").first();
  await card.press("Enter");
  const label = await card.getAttribute("aria-label");
  await button(page, words.confirm).click();
  await expect(page.getByRole("heading", { name: words.yourCharacter })).toBeVisible();
  return label!.replace(/, (up|en pie)$/, "");
}

test("two friends play a whole game without writing, each one in their language", async ({ page, friendPage }) => {
  await page.goto("./");
  await button(page, "Play with a friend").click();
  await expect(page.getByText("Play only with somebody you know.")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("combobox", { name: "Your nickname (optional)" }).selectOption(ENGLISH.name);
  await button(page, "Create the room").click();
  await button(page, "Copy the link").click();
  await expect(page.getByText("The link was copied.")).toBeVisible();
  await expectAccessible(page);

  await friendPage.goto(await page.evaluate(() => navigator.clipboard.readText()));
  await expect(friendPage.getByText("Juega solo con alguien que conozcas.")).toBeVisible();
  await expectAccessible(friendPage);
  await friendPage.getByRole("combobox", { name: "Tu apodo (opcional)" }).selectOption(SPANISH.name);
  await friendPage.getByRole("dialog").getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Penguin joined.")).toBeVisible();
  const admin = { page, words: ENGLISH, character: await choose(page, ENGLISH) };
  await expect(page.getByText("Penguin is choosing.")).toBeVisible();
  const friend = { page: friendPage, words: SPANISH, character: await choose(friendPage, SPANISH) };
  await expect(friendPage.getByText("Delfín tiene que empezar la partida.")).toBeVisible();
  await expectAccessible(page);
  await button(page, "Start the game").click();

  // The server chooses who has the first turn.
  const turn = page.getByRole("status").filter({ hasText: /turn/ });
  await expect(turn).toBeVisible();
  const isAdminFirst = (await turn.innerText()).toLowerCase().includes("your turn");
  const [first, second] = isAdminFirst ? [admin, friend] : [friend, admin];
  await first.page.getByRole("radio").last().press("Space");
  await expect(first.page.getByRole("textbox")).toHaveCount(0);
  await expectAccessible(first.page);
  await button(first.page, first.words.question).click();
  const answers = second.page.getByRole("group", { name: second.words.question });
  await expect(answers.getByRole("button")).toHaveText(second.words.answers);
  await expectAccessible(second.page);
  await answers.getByRole("button").first().click();
  await expect(first.page.getByRole("status")).toContainText(first.words.answered);
  await boardOf(first.page, first.words).getByRole("button").last().press("Enter");
  await expect(second.page.getByText(second.words.lowered)).toBeVisible();

  await button(first.page, first.words.guess).click();
  await first.page.getByRole("radio", { name: second.character }).press("Space");
  await button(first.page, `${first.words.confirmGuess}${second.character}`).click();
  await expect(first.page.getByText(first.words.won)).toBeVisible();
  await expect(second.page.getByText(second.words.lost)).toBeVisible();
  await expect(second.page.getByRole("figure", { name: second.words.theirCharacter })).toContainText(first.character);
  await expect(second.page.getByRole("listitem").first()).toHaveText(second.words.entry);

  await button(first.page, first.words.again).click();
  await expect(second.page.getByText(second.words.wantsAgain)).toBeVisible();
  await expectAccessible(second.page);
  await button(second.page, second.words.again).click();
  for (const { page: open, words } of [admin, friend]) {
    await expect(open.getByRole("heading", { name: words.choose })).toBeVisible();
  }
});
