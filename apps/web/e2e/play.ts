import { AxeBuilder } from "@axe-core/playwright";
import { type BrowserContext, type ConsoleMessage, expect, type Page, test as base } from "@playwright/test";

/* What the tests share. They only know what a person can see, hear or touch. */

/** Only the pictures come from other sites. The game works without them, so their failures don't count. */
const PICTURE_SITES = ["last-airbender-api.fly.dev", "vignette.wikia.nocookie.net"];
const OTHER_SITES = new RegExp(`${PICTURE_SITES.join("|").replaceAll(".", "\\.")}|Game error: pictures_not_loaded`);
/** But the policy of the page must let the browser ask for them. */
const isFromOtherSites = (message: ConsoleMessage): boolean =>
  !message.text().includes("Content Security Policy") &&
  (OTHER_SITES.test(message.text()) || OTHER_SITES.test(message.location().url));

function collectErrors(context: BrowserContext, errors: string[], baseURL?: string): void {
  const { host: ours } = new URL(baseURL!);
  context.on("weberror", (error) => errors.push(String(error.error())));
  // Each site that the page asks learns the address of the person.
  context.on("request", (request) => {
    const { protocol, host } = new URL(request.url());
    if (/^https?:$/.test(protocol) && host !== ours && !PICTURE_SITES.includes(host)) errors.push(`It asks ${host}`);
  });
  context.on("console", (message) => {
    if (message.type() === "error" && !isFromOtherSites(message)) errors.push(message.text());
  });
}

interface Fixtures {
  pageErrors: string[];
  /** Another person, who shares nothing with the one of `page` and has the browser in Spanish. */
  friendPage: Page;
}

/** Any other error, in any tab, fails the test, even if the game goes on. */
export const test = base.extend<Fixtures>({
  friendPage: async ({ browser, contextOptions, viewport, baseURL, pageErrors }, run) => {
    const context = await browser.newContext({ ...contextOptions, viewport, baseURL, locale: "es-MX" });
    collectErrors(context, pageErrors, baseURL);
    await run(await context.newPage());
    await context.close();
  },
  pageErrors: [
    async ({ context, baseURL }, run) => {
      const errors: string[] = [];
      collectErrors(context, errors, baseURL);
      await run(errors);
      expect(errors, "errors in the page").toEqual([]);
    },
    { auto: true },
  ],
});

/** WCAG 2.2, levels A and AA, as far as a program can tell. */
export async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"])
    .analyze();
  const problems = violations.flatMap(({ id, nodes }) => nodes.map(({ html }) => `${id}: ${html}`));
  // Soft: the test goes on, so one run shows the problems of every screen.
  expect.soft(problems, "accessibility problems").toEqual([]);
}

export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
export const boardOf = (page: Page) => page.getByRole("region", { name: "Board" });
const canvasOf = (page: Page) => boardOf(page).locator("canvas");
export const chatOf = (page: Page) => page.getByRole("region", { name: "Chat" });

/** The simple rival can answer this one about any character. */
export async function askSomething(page: Page): Promise<void> {
  await page.getByRole("textbox", { name: "Your question" }).fill("Is your character human?");
  await button(page, "Send").click();
  await expect(chatOf(page).getByText(/^(Yes|No), my character is(n't)? human\.$/)).toBeVisible();
}

/** Its name while the rival waits for an answer. */
export const answerField = (page: Page) => page.getByRole("textbox", { name: "Your answer" });

/** Either side can start. "Partly" rules nobody out, so the rival can't win before the test ends. */
export async function answerUntilMyTurn(page: Page): Promise<void> {
  const myTurn = page.getByRole("status").filter({ hasText: "Your turn" });
  const answer = answerField(page);
  await expect(myTurn.or(answer)).toBeVisible();
  if (await answer.isVisible()) {
    await answer.fill("Partly");
    await button(page, "Send").click();
  }
  await expect(myTurn).toBeVisible();
}

/** The board without 3D also has a canvas, for its sky. Only the real one draws with WebGL. */
export async function expect3DBoard(page: Page): Promise<void> {
  await expect(page.getByText("Setting up the board…")).toBeHidden();
  const canvas = canvasOf(page);
  await expect(canvas).toBeVisible();
  const has3D = await canvas.evaluate(
    (element) => element instanceof HTMLCanvasElement && element.getContext("webgl2") !== null,
  );
  expect(has3D, "the board is drawn in 3D").toBe(true);
}

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Press = "click" | "tap";

/** Clicks or taps the card that the keys lead to, on the drawing, and tells its name. */
export async function pressCard(page: Page, how: Press, ...keys: string[]): Promise<string> {
  const { name, place } = await findCard(page, keys);
  await pressDrawing(page, how, place);
  return name;
}

/** Clicks or taps a card on the drawing. That one falls, in the drawing too, and no other does. */
export async function lowerCard(page: Page, how: Press): Promise<void> {
  const { name, place, before } = await findCard(page, ["End", "ArrowLeft"]);
  await pressDrawing(page, how, place);
  // Away from the card, which would look larger under the mouse.
  if (how === "click") await page.mouse.move(0, 0);
  await expect(boardOf(page).getByRole("button", { name: /, down$/ })).toHaveAccessibleName(`${name}, down`);
  await expect
    .poll(async () => (await compare(page, before, place)).changed, { message: `${name} falls in the drawing` })
    .toBeGreaterThan(0.6);
}

/** Fails if anything covers the canvas there, such as the buttons of the board without 3D. */
async function pressDrawing(page: Page, how: Press, { x, y, width, height }: Area): Promise<void> {
  const canvas = canvasOf(page);
  const corner = (await canvas.boundingBox())!;
  await canvas[how]({ position: { x: x + width / 2 - corner.x, y: y + height / 2 - corner.y } });
}

/**
 * Finds a card by looking at the board. The keys choose one, and the board draws a blue frame
 * around it. So its place comes from the drawing, and the test knows nothing about the camera.
 */
async function findCard(page: Page, keys: readonly string[]) {
  const cards = boardOf(page).getByRole("button");
  let before = "";
  let place: Area = { x: 0, y: 0, width: 0, height: 0 };
  await expect(async () => {
    await cards.first().focus();
    before = await look(page);
    for (const key of keys) await page.keyboard.press(key);
    // Until the camera and the card have stopped.
    await expect(async () => {
      const last = place;
      place = (await compare(page, before)).newBlue;
      expect(place).toEqual(last);
    }).toPass({ timeout: 10_000 });
    // A picture with the same blue may have arrived meanwhile. Then it isn't like a card: look again.
    expect(place.width / place.height).toBeGreaterThan(0.6);
    expect(place.width / place.height).toBeLessThan(1.1);
  }).toPass({ timeout: 60_000 });
  const label = await boardOf(page).locator("button:focus").getAttribute("aria-label");
  return { name: label?.replace(/, up$/, "") ?? "", place, before };
}

/** The screen as it is now, as the address of an image. */
async function look(page: Page): Promise<string> {
  const image = (await page.screenshot({ scale: "css" })) as { toString(as: "base64"): string };
  return `data:image/png;base64,${image.toString("base64")}`;
}

/** Compares an earlier look with the screen as it is now. An empty page does it, not the game's. */
async function compare(page: Page, before: string, area?: Area) {
  const after = await look(page);
  const empty = await page.context().newPage();
  const result = await empty.evaluate(comparePictures, { before, after, area });
  await empty.close();
  return result;
}

async function comparePictures({ before, after, area }: { before: string; after: string; area?: Area }) {
  const read = async (url: string) => {
    const image = await createImageBitmap(await (await fetch(url)).blob());
    const { x, y, width, height } = area ?? { x: 0, y: 0, width: image.width, height: image.height };
    const pen = new OffscreenCanvas(width, height).getContext("2d")!;
    pen.drawImage(image, -x, -y);
    return pen.getImageData(0, 0, width, height);
  };
  const [old, now] = [await read(before), await read(after)];
  const isFrameBlue = (data: Uint8ClampedArray, i: number) =>
    data[i]! < 45 && data[i + 2]! > 90 && data[i + 2]! > data[i + 1]! * 2;
  let [left, top, right, bottom, changed] = [now.width, now.height, 0, 0, 0];
  for (let i = 0; i < now.data.length; i += 4) {
    const difference = [0, 1, 2].reduce((sum, c) => sum + Math.abs(now.data[i + c]! - old.data[i + c]!), 0);
    if (difference > 45) changed++;
    if (!isFrameBlue(now.data, i) || isFrameBlue(old.data, i)) continue;
    const x = (i / 4) % now.width;
    const y = Math.floor(i / 4 / now.width);
    [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
  }
  return {
    /** The edges of what has turned into the blue of the frame. */
    newBlue: { x: left, y: top, width: right - left, height: bottom - top },
    /** The share of the picture that looks different, from 0 to 1. */
    changed: changed / (now.width * now.height),
  };
}
