import { questionsFor } from "@whox-that/core/characters";
import { CHARACTER_COUNT, type Phase, type PlayerAction } from "@whox-that/core/game";
import type { ToServer } from "@whox-that/core/protocol";
import { QUESTIONS, questionText } from "@whox-that/core/shared";
import { board, hasStopped, type Situation, status } from "./situation";

export type Message = {
  [Name in keyof ToServer]: { readonly name: Name; readonly data: Parameters<ToServer[Name]>[0] };
}[keyof ToServer];

/** What to do with a line that the person typed, in this order. */
export interface Step {
  readonly say?: readonly string[];
  readonly send?: readonly Message[];
  /** Only if the server accepted all the messages. */
  readonly then?: "quit" | "menu" | "playAgain";
}

interface Command {
  /** What goes after its name. */
  readonly use?: string;
  readonly help: string;
  /** If the help shows it now. The server decides if it is allowed. */
  readonly isUseful: (now: Situation) => boolean;
  readonly run: (typed: string, now: Situation) => Step;
}

const say = (...lines: string[]): Step => ({ say: lines });
const tell = (name: "start" | "leave" | "rematch"): Step => ({ send: [{ name, data: {} }] });
const act = (...actions: PlayerAction[]): Step => ({
  send: actions.map((action) => ({ name: "act", data: { action } })),
});

const isPlaying = ({ room, game }: Situation) =>
  room ? room.state === "playing" : game !== null && game.view.phase !== "ended";
const hasEnded = ({ game }: Situation) => game?.view.phase === "ended";
const isMyStep =
  (...phases: Phase[]) =>
  ({ game }: Situation) =>
    game?.view.toAct === "player" && phases.includes(game.view.phase);

/** The positions of the cards with these numbers. Null if one is wrong, or if there is none. */
function positionsIn(typed: string): number[] | null {
  const numbers = typed.split(/[\s,]+/).filter(Boolean).map(Number);
  const areRight = numbers.every((number) => Number.isInteger(number) && number >= 1 && number <= CHARACTER_COUNT);
  return numbers.length > 0 && areRight ? [...new Set(numbers)].map((number) => number - 1) : null;
}
const NO_CARDS = "There are no cards yet.";

const withCharacter =
  (type: "choose" | "guess") =>
  (typed: string, { game }: Situation): Step => {
    if (!game) return say(NO_CARDS);
    const [position = -1, ...others] = positionsIn(typed) ?? [];
    const card = game.view.own.cards[position];
    if (!card || others.length > 0) return say(`Write the number of one card, such as /${type} 5. See them with /cards.`);
    return act({ type, character: card.character });
  };

const moveCards =
  (down: boolean) =>
  (typed: string, { game }: Situation): Step => {
    if (!game) return say(NO_CARDS);
    const name = down ? "lower" : "raise";
    const positions = positionsIn(typed);
    if (!positions) return say(`Write the numbers of the cards, such as /${name} 3 12. See them with /cards.`);
    const toMove = positions.filter((position) => game.view.own.cards[position]?.down !== down);
    if (toMove.length === 0) return say(`That is already ${down ? "lowered" : "up"}.`);
    return act(...toMove.map((position) => ({ type: "setCard", position, down }) as const));
  };

/** The ready-made questions of this game. The number of each one is its place in the whole list. */
function showQuestions(typed: string, { game }: Situation): Step {
  if (!game) return say(NO_CARDS);
  const topics = [...new Set(QUESTIONS.map((question) => question.topic))];
  const topic = typed === "" ? undefined : topics.find((name) => name.toLowerCase().startsWith(typed.toLowerCase()));
  if (!topic) return say(`Write a topic, such as /questions hair. The topics are ${topics.join(", ")}.`);
  const lines = questionsFor(game.characters).map(
    (question, index) => [question.topic, `${String(index + 1).padStart(2)} ${questionText(question.code, "en")}`] as const,
  );
  return say(...lines.filter(([name]) => name === topic).map(([, line]) => line));
}

function askReady(typed: string, { game }: Situation): Step {
  const question = game && questionsFor(game.characters)[Number(typed || NaN) - 1];
  return question
    ? act({ type: "askReady", question: question.code })
    : say("Write the number of a question, such as /ask 12. See them with /questions.");
}

/** Only a friend asks them. */
const isReadyAsked = (now: Situation) => isMyStep("answering")(now) && now.game?.view.history.at(-1)?.type === "ready";

function giveUp(typed: string, now: Situation): Step {
  if (!isPlaying(now)) return say("Nobody is playing now. To go out, use /leave.");
  if (typed !== "yes") return say("You will lose this game. If you are sure, use /giveup yes.");
  // The rules don't offer it at every moment against the simple rival, but leaving that game is also a loss.
  return now.game?.view.own.canSurrender ? act({ type: "surrender" }) : tell("leave");
}

function leave(_: string, now: Situation): Step {
  if (isPlaying(now)) return say("You are playing. Use /giveup to lose the game, or /quit to go on with it later.");
  return { ...(now.room && tell("leave")), then: "menu" };
}

/** The last answer of the rival. In the turn of the person, only the rival answers. */
function lastAnswer({ game }: Situation): string | null {
  let isMyTurn = false;
  let last: string | null = null;
  for (const message of game?.messages ?? []) {
    if (message.role === "system") {
      if (message.key === "event.turnStarted") isMyTurn = message.params.side === "player";
    } else if (isMyTurn && message.role === "rival" && "text" in message) last = message.id;
  }
  return last;
}

function report(typed: string, now: Situation): Step {
  if (!now.room) {
    const messageId = lastAnswer(now);
    if (messageId === null) return say("There is no answer to report yet.");
    return { say: ["If the server accepts it, the last answer is reported."], send: [{ name: "report", data: { messageId, reason: "wrong_answer" } }] };
  }
  const reason = (["offensive", "unfair"] as const).find((one) => one === typed);
  if (typed !== "" && !reason) return say("The reason can be offensive or unfair, or nothing.");
  return { send: [{ name: "report", data: { reason } }] };
}

function rematch(_: string, now: Situation): Step {
  if (now.room) return tell("rematch");
  // Against the simple rival it is a new game, and this one would be a draw.
  return hasEnded(now) ? { then: "playAgain" } : say("This game hasn't ended.");
}

const choose = (choice: "simple" | "tryAgain"): Step => ({ send: [{ name: "rivalChoice", data: { choice } }] });

const COMMANDS: Record<string, Command> = {
  choose: {
    use: "<number>",
    help: "Choose your character. You can't change it later.",
    isUseful: ({ game }) => game?.view.phase === "choosing" && game.view.own.secret === null,
    run: withCharacter("choose"),
  },
  start: {
    help: "Start the game",
    isUseful: ({ room }) =>
      room?.state === "choosing" && room.admin === "player" && room.player.hasChosen && !!room.rival?.hasChosen,
    run: () => tell("start"),
  },
  questions: {
    use: "<topic>",
    help: "Show the questions that you can ask without writing",
    isUseful: (now) => now.room !== null && isMyStep("asking")(now),
    run: showQuestions,
  },
  ask: {
    use: "<number>",
    help: "Ask one of them",
    isUseful: (now) => now.room !== null && isMyStep("asking")(now),
    run: askReady,
  },
  yes: { help: "Answer yes", isUseful: isReadyAsked, run: () => act({ type: "answerReady", answer: "yes" }) },
  no: { help: "Answer no", isUseful: isReadyAsked, run: () => act({ type: "answerReady", answer: "no" }) },
  accept: { help: "Accept the answer", isUseful: isMyStep("reviewing"), run: () => act({ type: "accept" }) },
  better: {
    use: "[text]",
    help: "Ask for a better answer",
    isUseful: isMyStep("reviewing"),
    run: (text) => act({ type: "requestBetter", text }),
  },
  dontknow: { help: "Say that you don't know", isUseful: isMyStep("answering"), run: () => act({ type: "dontKnow" }) },
  clarify: {
    use: "[text]",
    help: "Ask for a clearer question",
    isUseful: (now) => isMyStep("answering")(now) && !!now.game?.view.clarificationsLeft,
    run: (text) => act({ type: "askToClarify", text }),
  },
  guess: {
    use: "<number>",
    help: "Guess the character of your rival. If you have turns, a wrong guess ends yours.",
    isUseful: ({ game }) => game?.view.canGuess === true,
    run: withCharacter("guess"),
  },
  lower: {
    use: "<numbers>",
    help: "Lower one or more cards",
    isUseful: (now) => now.game !== null && !hasEnded(now),
    run: moveCards(true),
  },
  raise: {
    use: "<numbers>",
    help: "Raise them again",
    isUseful: (now) => !hasEnded(now) && !!now.game?.view.own.cards.some(({ down }) => down),
    run: moveCards(false),
  },
  end: {
    help: "End your turn",
    isUseful: isMyStep("asking", "reviewing", "lowering"),
    run: () => act({ type: "endTurn" }),
  },
  cards: {
    help: "Show your cards",
    isUseful: ({ game }) => game !== null,
    run: (_, { game }) => say(...(game ? board(game) : [NO_CARDS])),
  },
  claim: {
    help: "Win, because your friend doesn't play",
    isUseful: ({ game, at }) => (game?.view.claimWinAt ?? Infinity) <= at,
    run: () => act({ type: "claimWin" }),
  },
  report: {
    use: "[reason]",
    help: "With a friend, end the game without a winner, because they are offensive or unfair. Against the AI, report its last answer.",
    isUseful: (now) => (now.room ? isPlaying(now) || hasEnded(now) : !!now.game?.hasAiAnswers && lastAnswer(now) !== null),
    run: report,
  },
  anyway: {
    help: "Send the message that may be offensive, with a mark",
    isUseful: ({ offensive }) => offensive !== null,
    run: (_, { offensive }) =>
      offensive ? { send: [{ name: "act", data: { action: offensive, sendAnyway: true } }] } : say("There is no such message."),
  },
  tryagain: { help: "Ask the AI again", isUseful: hasStopped, run: () => choose("tryAgain") },
  simple: { help: "Go on with the simple rival", isUseful: hasStopped, run: () => choose("simple") },
  giveup: { help: "Lose the game", isUseful: isPlaying, run: giveUp },
  rematch: {
    help: "Play again",
    isUseful: (now) => hasEnded(now) && (!now.room || (!!now.room.rival && !now.room.player.wantsRematch)),
    run: rematch,
  },
  leave: { help: "Go back to the menu", isUseful: (now) => !isPlaying(now), run: leave },
  help: { help: "Show what you can do now", isUseful: () => true, run: (_, now) => showHelp(now) },
  quit: { help: "Close this, and go on later", isUseful: () => true, run: () => ({ then: "quit" }) },
};

function showHelp(now: Situation): Step {
  const useful = Object.entries(COMMANDS).filter(([, { isUseful }]) => isUseful(now));
  return say(
    status(now),
    ...useful.map(([name, { use = "", help: text }]) => `  ${`/${name} ${use}`.padEnd(20)}${text}`),
  );
}

/** Without a command, the text is a question or an answer. */
function write(text: string, now: Situation): Step {
  if (now.room?.settings.callMode) {
    return say("There is no chat in call mode. Talk in your call, and see the commands with /help.");
  }
  if (isMyStep("asking")(now)) return act({ type: "ask", text });
  if (isMyStep("answering")(now)) return act({ type: "answer", text });
  return say(`You can't write a message now. ${status(now)}`);
}

export function read(line: string, now: Situation): Step {
  const typed = line.trim();
  if (typed === "") return say(status(now));
  const [, name = "", rest = ""] = /^\/(\S*)\s*(.*)$/s.exec(typed) ?? [];
  if (!typed.startsWith("/")) return write(typed, now);
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  return command ? command.run(rest, now) : say(`There is no command /${name}. See them with /help.`);
}
