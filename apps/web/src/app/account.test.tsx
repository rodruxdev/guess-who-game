import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { account, guest } from "../session/testing";
import { button, GAME, isBlocked, openApp, ROOM } from "./testing";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  history.replaceState(null, "", "/");
});

const EMAIL = "ana@example.com";
const BACK = `${import.meta.env.BASE_URL}?from=sign-in`;
const canSignIn = (...signIn: ReturnType<typeof guest>["signIn"]) => ({ ...guest(), signIn });
const linkFor = (email: string, language = "en") => [
  "/api/auth/sign-in/magic-link",
  { email, callbackURL: BACK, metadata: { language } },
];
const SENT = { status: true };
const failure = (code: string) => ({ error: { code } });
const dialog = (name: string) => within(screen.getByRole("dialog", { name }));
const title = () => screen.getByRole("heading", { level: 1, hidden: true });
const news = () => within(screen.getByRole("main")).getByRole("status");

/** In the dialog to sign in. */
async function openSignIn(me = canSignIn("email")) {
  const app = await openApp({ me });
  await app.user.click(button("Sign in"));
  return app;
}
/** The link was sent. */
async function askForLink() {
  const app = await openSignIn();
  await app.user.type(screen.getByRole("textbox", { name: "Your email" }), `${EMAIL}{Enter}`);
  await app.server.answer(SENT);
  return app;
}
/** In the dialog of the account. */
async function openAccount(changes?: Parameters<typeof account>[0]) {
  const app = await openApp({ me: account(changes) });
  await app.user.click(button("Your account"));
  return app;
}

describe("the button of the home screen", () => {
  const names = () => within(screen.getByRole("banner")).getAllByRole("button").slice(3).map(({ textContent }) => textContent);

  it.each([
    ["Sign in, for a guest", canSignIn("email"), ["Sign in"]],
    ["nothing, if the server has no way to sign in", canSignIn(), []],
    ["the name of the account", account({ name: "Ana" }), ["Ana"]],
    ["Your account, without a name", account(), ["Your account"]],
    ["the account, also if nobody else can sign in now", account({ signIn: [] }), ["Your account"]],
  ])("is %s", async (_, me, expected) => {
    await openApp({ me });
    expect(names()).toEqual(expected);
  });

  it("says what a name is for", async () => {
    await openApp({ me: account({ name: "Ana" }) });
    expect(button("Ana, Your account")).toBeVisible();
  });

  it("isn't there while nobody knows who the person is, so an account never looks like a guest", async () => {
    const { user, server } = await openApp({ me: null });
    expect(names()).toEqual([]);
    await server.answer(failure("server_error"), 500);
    expect(names()).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent("The server has a problem. Try again in a moment.");
    await user.click(button("Try again"));
    await server.answer(account());
    expect(names()).toEqual(["Your account"]);
  });
});

describe("signing in with a link", () => {
  it.each([
    [
      "en",
      "Sign in",
      "Your email",
      "Send me a link",
      [
        "With an account, you have 3 games against the AI each day, and we keep your wins, losses and draws.",
        "We don't save your email, only a code made from it.",
        "If you are under 18, ask your parents first.",
      ],
      "Look at your email",
      [
        "We sent a link to ana@example.com.",
        "It works for 10 minutes, and only once. If you don't see it, look in your spam.",
        "If you open it in this same browser, your open game comes with you.",
      ],
    ],
    [
      "es",
      "Iniciar sesión",
      "Tu correo",
      "Enviarme un enlace",
      [
        "Con una cuenta tienes 3 partidas contra la IA cada día, y guardamos tus victorias, derrotas y empates.",
        "No guardamos tu correo, solo un código hecho a partir de él.",
        "Si tienes menos de 18 años, primero pide permiso a tus papás.",
      ],
      "Revisa tu correo",
      [
        "Enviamos un enlace a ana@example.com.",
        "Funciona durante 10 minutos y una sola vez. Si no lo ves, búscalo en el spam.",
        "Si lo abres en este mismo navegador, tu partida abierta va contigo.",
      ],
    ],
    [
      "pt",
      "Fazer login",
      "Seu e-mail",
      "Receber um link",
      [
        "Com uma conta, você tem 3 jogos contra a IA por dia, e guardamos suas vitórias, derrotas e empates.",
        "Não guardamos seu e-mail, só um código feito a partir dele.",
        "Se você tem menos de 18 anos, primeiro peça permissão aos seus pais.",
      ],
      "Confira seu e-mail",
      [
        "Enviamos um link para ana@example.com.",
        "Ele funciona por 10 minutos e só uma vez. Se não aparecer, procure no spam.",
        "Se você abrir neste mesmo navegador, seu jogo aberto vai com você.",
      ],
    ],
  ] as const)("says what an account gives, and then where the link is: %s", async (language, signIn, field, send, texts, sentTitle, sent) => {
    const { user, server } = await openApp({ language, me: canSignIn("email") });
    await user.click(button(signIn));
    for (const text of texts) expect(dialog(signIn).getByText(text)).toBeVisible();
    const email = dialog(signIn).getByRole("textbox", { name: field });
    expect(email).toHaveFocus();
    // The right keyboard on a phone, and the email that the browser knows.
    expect(email).toHaveAttribute("type", "email");
    expect(email).toHaveAttribute("autocomplete", "email");

    await user.type(email, EMAIL);
    await user.click(button(send));
    expect(server.asked()).toEqual(["/api/me", linkFor(EMAIL, language)]);
    await server.answer(SENT);
    for (const text of sent) expect(dialog(sentTitle).getByText(text)).toBeVisible();
  });

  it("says that an email is wrong next to the field, before any request", async () => {
    const { user, server } = await openSignIn();
    const email = screen.getByRole("textbox", { name: "Your email" });
    const text = "Write a complete email, such as ana@example.com.";
    for (const wrong of ["", "ana", "ana@example"]) {
      await user.clear(email);
      if (wrong) await user.type(email, wrong);
      expect(email).toHaveAttribute("aria-invalid", "false");
      await user.click(button("Send me a link"));
      expect(email).toHaveAccessibleDescription(text);
      expect(email).toHaveAttribute("aria-invalid", "true");
      expect(email).toHaveFocus();
    }
    expect(server.asked()).toEqual(["/api/me"]);
    await user.clear(email);
    expect(screen.queryByText(text)).toBeNull();
    await user.type(email, EMAIL);
    await user.click(button("Send me a link"));
    expect(server.asked().at(-1)).toEqual(linkFor(EMAIL));
  });

  it("brings the browser back to the path where the web app is", async () => {
    vi.stubEnv("BASE_URL", "/guess-who-game/");
    vi.resetModules();
    expect((await import("./signInReturn")).COME_BACK_TO).toBe("/guess-who-game/?from=sign-in");
  });

  it("sends one request, and the button waits", async () => {
    const { user, server } = await openSignIn();
    await user.type(screen.getByRole("textbox", { name: "Your email" }), `${EMAIL}{Enter}{Enter}`);
    expect(isBlocked(button("Send me a link"))).toBe(true);
    await user.click(button("Send me a link"));
    expect(server.asked()).toHaveLength(2);
  });

  it.each([
    ["too_many_requests", 429, "Too many tries. Wait some minutes."],
    ["server_error", 500, "We couldn't send the email. Check the address, or try again in some minutes."],
    ["invalid_request", 400, "Something went wrong. Reload the page and try again."],
  ])("says why no link was sent, and keeps the email: %s", async (code, status, text) => {
    const { user, server } = await openSignIn();
    const email = screen.getByRole("textbox", { name: "Your email" });
    await user.type(email, `${EMAIL}{Enter}`);
    await server.answer(failure(code), status);
    expect(dialog("Sign in").getByText(text)).toHaveAttribute("role", "alert");
    expect(email).toHaveValue(EMAIL);
    await user.click(button("Send me a link"));
    expect(screen.queryByText(text)).toBeNull();
    expect(server.asked()).toHaveLength(3);
  });

  it("says that nobody answers", async () => {
    const { user, server } = await openSignIn();
    await user.type(screen.getByRole("textbox", { name: "Your email" }), `${EMAIL}{Enter}`);
    await server.fail();
    expect(dialog("Sign in").getByText("The server doesn't answer. Check your connection.")).toBeVisible();
  });

  it("moves to the next message, which a screen reader reads with its button, and the focus comes back at the end", async () => {
    const { user } = await askForLink();
    const close = dialog("Look at your email").getByRole("button", { name: "Close" });
    expect(close).toHaveFocus();
    expect(close).toHaveAccessibleDescription(/^We sent a link to ana@example\.com\. It works for 10 minutes/);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button("Sign in")).toHaveFocus();
  });

  it("can send it again, and says it", async () => {
    const { user, server } = await askForLink();
    const again = button("Send it again");
    await user.click(again);
    await user.click(again);
    expect(server.asked()).toEqual(["/api/me", linkFor(EMAIL), linkFor(EMAIL)]);
    expect(isBlocked(again)).toBe(true);
    await server.answer(SENT);
    expect(within(screen.getByRole("dialog")).getByRole("status")).toHaveTextContent("We sent another link.");
    await user.click(again);
    expect(within(screen.getByRole("dialog")).getByRole("status")).toBeEmptyDOMElement();
    await server.answer(failure("too_many_requests"), 429);
    expect(dialog("Look at your email").getByRole("alert")).toHaveTextContent("Too many tries. Wait some minutes.");
    expect(again).toHaveFocus();
  });

  it("can go to another email", async () => {
    const { user, server } = await askForLink();
    await user.click(button("Use another email"));
    const email = dialog("Sign in").getByRole("textbox", { name: "Your email" });
    expect(email).toHaveFocus();
    expect(email).toHaveValue(EMAIL);
    await user.clear(email);
    await user.type(email, "ben@example.com{Enter}");
    await server.answer(SENT);
    expect(server.asked().at(-1)).toEqual(linkFor("ben@example.com"));
    expect(dialog("Look at your email").getByText("We sent a link to ben@example.com.")).toBeVisible();
  });

  it("keeps the email nowhere", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { user } = await askForLink();
    expect(setItem).not.toHaveBeenCalled();
    expect(location.href).not.toContain("ana");
    await user.click(button("Close"));
    await user.click(button("Sign in"));
    expect(screen.getByRole("textbox", { name: "Your email" })).toHaveValue("");
  });
});

describe("the other ways to sign in", () => {
  const google = () => screen.queryByRole("button", { name: "Continue with Google" });
  const github = () => screen.queryByRole("button", { name: "Continue with GitHub" });

  it("are only the ones of the server, after the email", async () => {
    const first = await openSignIn();
    expect([google(), github()]).toEqual([null, null]);
    first.unmount();
    const second = await openSignIn(canSignIn("google", "github", "email"));
    const email = screen.getByRole("textbox", { name: "Your email" });
    for (const way of [google()!, github()!]) {
      expect(email.compareDocumentPosition(way) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    second.unmount();
    await openSignIn(canSignIn("google"));
    expect(google()).toBeVisible();
    expect(github()).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Your email" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send me a link" })).toBeNull();
  });

  it("go to the address that the server gives", async () => {
    const { user, server } = await openSignIn(canSignIn("google", "email"));
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    await user.click(google()!);
    await user.click(google()!);
    expect(server.asked()).toEqual(["/api/me", ["/api/auth/sign-in/social", { provider: "google", callbackURL: BACK }]]);
    await server.answer(failure("server_error"), 500);
    expect(dialog("Sign in").getByText("The server has a problem. Try again in a moment.")).toBeVisible();
    await user.click(google()!);
    await server.answer({ url: "https://accounts.google.com/x", redirect: true });
    expect(assign).toHaveBeenCalledExactlyOnceWith("https://accounts.google.com/x");
  });
});

describe("coming back from signing in", () => {
  const comeBack = (search: string, options: Parameters<typeof openApp>[0]) => {
    history.replaceState(null, "", `/play/${search}`);
    return openApp(options);
  };

  it.each([
    ["en", "You are signed in."],
    ["es", "Ya iniciaste sesión."],
    ["pt", "Você entrou na sua conta."],
  ] as const)("says it in the home screen, and cleans the address: %s", async (language, text) => {
    const { server } = await comeBack("?from=sign-in", { language, me: null });
    expect(location.href).toMatch(/\/play\/$/);
    expect(news()).toBeEmptyDOMElement();
    await server.answer(account());
    expect(news()).toHaveTextContent(text);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["the game", GAME, "Continue game"],
    ["the room", ROOM, "Go back to the room"],
  ])("offers %s that came along", async (_, returnTo, name) => {
    const { user, server } = await comeBack("?from=sign-in", { me: account({ returnTo }) });
    expect(button(name)).toHaveClass("bg-orange");
    await user.click(button(name));
    await server.open();
    expect(server.socket.sent.map(({ data }) => data)).toEqual([returnTo]);
  });

  it("says it only once", async () => {
    const { user, server } = await comeBack("?from=sign-in", { me: account() });
    await user.click(button("Play against the simple rival"));
    await server.answer(GAME);
    await server.close("lost");
    await user.click(button("Home"));
    await server.answer(account());
    expect(news()).toBeEmptyDOMElement();
  });

  it("doesn't believe the address, because anybody can write it", async () => {
    await comeBack("?from=sign-in", { me: canSignIn("email") });
    expect(news()).toBeEmptyDOMElement();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["en", "INVALID_TOKEN", "This link doesn't work any more. Ask for another one."],
    ["es", "INVALID_TOKEN", "Este enlace ya no funciona. Pide otro."],
    ["pt", "INVALID_TOKEN", "Este link não funciona mais. Peça outro."],
    ["en", "email_not_verified", "That account has no verified email. Choose another way."],
    ["en", "email_not_found", "That account has no verified email. Choose another way."],
    ["en", "access_denied", "You couldn't sign in. Try again."],
    ["en", "<b>SECRET</b>", "You couldn't sign in. Try again."],
  ] as const)("opens the dialog with why it failed, and never shows the code: %s, %s", async (language, code, text) => {
    const search = `?from=sign-in&error=${encodeURIComponent(code)}&error_description=SECRET`;
    const { user } = await comeBack(search, { language, me: canSignIn("email") });
    expect(location.href).toMatch(/\/play\/$/);
    const [alert] = within(screen.getByRole("dialog")).getAllByRole("alert");
    expect(alert).toHaveTextContent(text);
    expect(document.body).not.toHaveTextContent(code);
    expect(document.body).not.toHaveTextContent("SECRET");
    const field = within(screen.getByRole("dialog")).getByRole("textbox");
    expect(field).toHaveFocus();
    // Or a screen reader would only read the field.
    expect(field).toHaveAccessibleDescription(text);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    // Nobody pressed a button to open it.
    expect(title()).toHaveFocus();
  });

  it("forgets why it failed when the person asks for another link", async () => {
    const { user, server } = await comeBack("?error=INVALID_TOKEN", { me: canSignIn("email") });
    await user.keyboard(`${EMAIL}{Enter}`);
    expect(screen.queryByText(/doesn't work any more/)).toBeNull();
    await server.answer(SENT);
    await user.click(button("Close"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(button("Sign in"));
    expect(screen.queryByText(/doesn't work any more/)).toBeNull();
  });

  it("only says that they are signed in when they open the same link twice", async () => {
    await comeBack("?from=sign-in&error=INVALID_TOKEN", { me: account() });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(news()).toHaveTextContent("You are signed in.");
  });

  it("waits until the server knows who they are", async () => {
    const { user, server } = await comeBack("?error=INVALID_TOKEN", { me: null });
    await server.answer(failure("server_error"), 500);
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(button("Try again"));
    await server.answer(canSignIn("email"));
    expect(dialog("Sign in").getByText(/doesn't work any more/)).toBeVisible();
  });

  it("keeps the link of a room", async () => {
    await comeBack("?from=sign-in#room=AB2XYZ", { me: account() });
    expect(location.href).toMatch(/\/play\/$/);
    expect(dialog("Join a room").getByRole("textbox")).toHaveValue("AB2XYZ");
  });
});

describe("the account", () => {
  const totals = {
    simple: { wins: 5, losses: 2, draws: 1 },
    ai: { wins: 1, losses: 4, draws: 0 },
    friend: { wins: 12, losses: 9, draws: 3 },
  };

  it.each([
    [
      "en",
      "Your account",
      "You have 1 game left against the AI today.",
      ["Your results", "Rival", "Wins", "Losses", "Draws", "Simple rival", "AI", "Friends"],
      ["Delete my account", "Close", "Sign out"],
    ],
    [
      "es",
      "Tu cuenta",
      "Hoy te queda 1 partida contra la IA.",
      ["Tus resultados", "Rival", "Victorias", "Derrotas", "Empates", "Rival sencillo", "IA", "Amigos"],
      ["Borrar mi cuenta", "Cerrar", "Cerrar sesión"],
    ],
    [
      "pt",
      "Sua conta",
      "Hoje você ainda tem 1 jogo contra a IA.",
      ["Seus resultados", "Rival", "Vitórias", "Derrotas", "Empates", "Rival simples", "IA", "Amigos"],
      ["Apagar minha conta", "Fechar", "Sair da conta"],
    ],
  ] as const)("has the games that are left and a table: %s", async (language, name, left, words, buttons) => {
    const { user } = await openApp({ language, me: account({ aiGamesLeft: 1, totals }) });
    await user.click(button(name));
    expect(dialog(name).getByText(left)).toBeVisible();
    const [caption, ...headers] = words;
    const table = within(dialog(name).getByRole("table", { name: caption }));
    expect(table.getAllByRole("columnheader").map(({ textContent }) => textContent)).toEqual(headers.slice(0, 4));
    expect(table.getAllByRole("rowheader").map(({ textContent }) => textContent)).toEqual(headers.slice(4));
    const rows = table.getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell").map(({ textContent }) => textContent))).toEqual([
      ["5", "2", "1"],
      ["1", "4", "0"],
      ["12", "9", "3"],
    ]);
    expect(dialog(name).getAllByRole("button").map(({ textContent }) => textContent)).toEqual(buttons);
    expect(dialog(name).getByRole("button", { name: buttons[1] })).toHaveFocus();
  });

  it.each([
    [0, "You have no games left against the AI today."],
    [3, "You have 3 games left against the AI today."],
  ])("with %i games left", async (aiGamesLeft, text) => {
    await openAccount({ aiGamesLeft });
    expect(dialog("Your account").getByText(text)).toBeVisible();
  });

  it("says that the totals can't be read now", async () => {
    await openAccount({ totals: null });
    expect(dialog("Your account").getByText("Your wins, losses and draws can't be read now.")).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("signs out once, and then the person is a guest who can read it", async () => {
    const { user, server } = await openAccount({ returnTo: GAME });
    expect(dialog("Your account").getByText(/an open game stays in your account/)).toBeVisible();
    await user.click(button("Sign out"));
    await user.click(button("Sign out"));
    expect(isBlocked(button("Sign out"))).toBe(true);
    expect(server.asked()).toEqual(["/api/me", ["/api/auth/sign-out", {}]]);
    await server.answer({ success: true });
    expect(server.asked().at(-1)).toBe("/api/me");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(title()).toHaveFocus();
    expect(news()).toHaveTextContent("You signed out.");
    await server.answer(canSignIn("email"));
    expect(button("Sign in")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Continue game" })).toBeNull();
    // Another dialog of the account doesn't open by itself.
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays when it can't sign out", async () => {
    const { user, server } = await openAccount();
    await user.click(button("Sign out"));
    await server.fail();
    expect(dialog("Your account").getByRole("alert")).toHaveTextContent("The server doesn't answer. Check your connection.");
    expect(isBlocked(button("Sign out"))).toBe(false);
    expect(button("Sign out")).toHaveFocus();
    await user.click(button("Close"));
    expect(button("Your account")).toHaveFocus();
  });

  it.each([
    [
      "en",
      ["Your account", "Delete my account", "Delete your account?", "Keep it", "Your account was deleted."],
      "This deletes your account and your totals. You can't undo it.",
    ],
    [
      "es",
      ["Tu cuenta", "Borrar mi cuenta", "¿Borrar tu cuenta?", "Conservarla", "Tu cuenta se borró."],
      "Esto borra tu cuenta y tus resultados. No se puede deshacer.",
    ],
    [
      "pt",
      ["Sua conta", "Apagar minha conta", "Apagar sua conta?", "Manter a conta", "Sua conta foi apagada."],
      "Isso apaga sua conta e seus resultados. Não dá para desfazer.",
    ],
  ] as const)("is deleted only after asking, with the safe button first: %s", async (language, words, text) => {
    const [yours, deleteIt, question, keep, deleted] = words;
    const { user, server } = await openApp({ language, me: account() });
    await user.click(button(yours));
    await user.click(button(deleteIt));
    const asking = dialog(question);
    expect(asking.getByText(text)).toBeVisible();
    const [safe, risky] = asking.getAllByRole("button");
    expect(safe).toHaveTextContent(keep);
    expect(safe).toHaveFocus();
    expect(safe).toHaveClass("bg-orange");
    expect(risky).not.toHaveClass("bg-orange");
    await user.click(safe!);
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: deleteIt })).toHaveFocus();
    expect(server.asked()).toEqual(["/api/me"]);

    await user.click(button(deleteIt));
    await user.click(dialog(question).getAllByRole("button")[1]!);
    expect(server.asked()).toEqual(["/api/me", ["/api/auth/delete-user", {}]]);
    await server.answer(failure("server_error"), 500);
    expect(dialog(question).getByRole("alert")).not.toBeEmptyDOMElement();
    await user.click(dialog(question).getAllByRole("button")[1]!);
    await server.answer({ success: true, message: "User deleted" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(title()).toHaveFocus();
    expect(news()).toHaveTextContent(deleted);
    await server.answer(canSignIn("email"));
    expect(within(screen.getByRole("banner")).getAllByRole("button")).toHaveLength(4);
  });
});
