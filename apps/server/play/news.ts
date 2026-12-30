import { type EndReason, otherSide, type Side } from "@whox-that/core/game";
import type { ChatMessage, GameMessage, RoomMessage } from "@whox-that/core/protocol";
import { questionText } from "@whox-that/core/shared";
import { board, cardOf, clock, nameOf, rivalOf, type Situation, status, waitingFor } from "./situation";

/** The lines to write after a message: only what changed, and what the game waits for if that is new. */
export function news(former: Situation, now: Situation): string[] {
  const lines = [
    ...(now.room ? roomNews(former.room, now.room) : []),
    ...(now.game ? gameNews(former.game, now.game) : []),
  ];
  const step = waitingFor(now);
  return step === null || step === waitingFor(former) ? lines : [...lines, status(now)];
}

function roomNews(former: RoomMessage | null, room: RoomMessage): string[] {
  const { rival, player, admin, settings, adminChangeAt } = room;
  const before = former?.rival ?? null;
  const name = nameOf(rival ?? before);
  const lines: string[] = [];
  if (!former) {
    const { language, timerMinutes, callMode } = settings;
    const timer = timerMinutes === null ? "without a timer" : `with a timer of ${timerMinutes} min for each step`;
    lines.push(`You are in the room ${room.code}, ${callMode ? "in call mode" : `with a chat in "${language}"`}, ${timer}.`);
  }
  if (rival && !before) lines.push(`${name} is in the room${rival.connected ? "" : ", but isn't connected"}.`);
  if (rival && before && rival.connected !== before.connected) {
    lines.push(rival.connected ? `${name} is connected.` : `${name} isn't connected now.`);
  }
  if (!rival && before) lines.push(`${name} has left the room.`);
  if (rival?.hasChosen && before?.hasChosen === false) lines.push(`${name} has chosen a character.`);
  if (admin !== former?.admin) {
    lines.push(admin === "player" ? "You are the admin, who starts the game." : `${name} is the admin, who starts the game.`);
  }
  if (adminChangeAt !== null && adminChangeAt !== former?.adminChangeAt && admin === "rival") {
    lines.push(`If ${name} doesn't come back, you will be the admin in ${clock(adminChangeAt - room.sentAt)}.`);
  }
  if (rival?.wantsRematch && !before?.wantsRematch) lines.push(`${name} wants a rematch. Accept it with /rematch.`);
  if (player.wantsRematch && !former?.player.wantsRematch) lines.push(`You want a rematch. Now ${name} has to accept it.`);
  return lines;
}

function gameNews(former: GameMessage | null, game: GameMessage): string[] {
  const { view, summary } = game;
  const chat = chatLines(game).slice(former?.messages.length ?? 0);
  const ending = summary && !former?.summary ? [secretsLine(game, summary.secrets)] : [];
  if (!former) {
    const title = view.phase === "choosing" ? "A new game. These are your cards:" : "You are in this game:";
    return [title, ...board(game), ...chat, ...ending];
  }
  const { own, other, claimWinAt } = view;
  const rival = rivalOf(game);
  const lines: string[] = [];
  if (own.secret !== null && former.view.own.secret === null) {
    lines.push(`Your character is ${cardOf(game, own.secret)}.`);
  }
  own.cards.forEach(({ character, down }, position) => {
    if (down === former.view.own.cards[position]?.down) return;
    lines.push(`You ${down ? "lowered" : "raised"} ${cardOf(game, character)}.`);
  });
  // The chat tells it in the games against the simple rival.
  if (view.mode === "human") {
    const moved = other.down.filter((down, position) => down !== former.view.other.down[position]);
    const lowered = moved.filter(Boolean).length;
    if (moved.length > 0) lines.push(movedCards(rival, lowered, moved.length - lowered, other.upCount));
  }
  if (own.missedTurns > former.view.own.missedTurns) lines.push("Your time is over.");
  if (other.missedTurns > former.view.other.missedTurns) lines.push(`The time of ${rival} is over.`);
  if (claimWinAt !== null && claimWinAt !== former.view.claimWinAt) {
    const wait = claimWinAt - game.sentAt;
    lines.push(
      wait <= 0
        ? `${rival} doesn't play. You can win now with /claim.`
        : `If ${rival} doesn't come back, you can win with /claim in ${clock(wait)}.`,
    );
  }
  return [...lines, ...chat, ...ending];
}

function movedCards(who: string, lowered: number, raised: number, upCount: number): string {
  const count = (cards: number) => `${cards} ${cards === 1 ? "card" : "cards"}`;
  const moves = [
    ...(lowered > 0 ? [`lowered ${count(lowered)}`] : []),
    ...(raised > 0 ? [`raised ${count(raised)}`] : []),
  ];
  return `${who} ${moves.join(" and ")}, and has ${upCount} up.`;
}

function secretsLine(game: GameMessage, secrets: Record<Side, string | null>): string {
  const secretOf = (side: Side) => (secrets[side] === null ? "nobody" : cardOf(game, secrets[side]));
  return `Your character was ${secretOf("player")}. The one of your rival was ${secretOf("rival")}.`;
}

const MARKS = {
  sent: "",
  invalid: " This doesn't count.",
  may_be_offensive: " This may be offensive.",
} satisfies Record<Extract<ChatMessage, { text: string }>["status"], string>;

/** One line for each message of the chat. */
function chatLines(game: GameMessage): string[] {
  const rival = rivalOf(game);
  const who = (side: Side) => (side === "player" ? "You" : rival);
  /** Whose turn it was at each moment, because only that side asks. */
  let turn: Side | null = null;
  return game.messages.map((message) => {
    if ("text" in message) {
      const { role, text, status } = message;
      return `${who(role)} ${role === turn ? "asked" : "answered"}: "${text}"${MARKS[status]}`;
    }
    switch (message.key) {
      case "chat.question":
        return `${who(message.role)} asked: "${questionText(message.params.question, "en")}"`;
      case "chat.yes":
        return `${who(message.role)} answered: "Yes"`;
      case "chat.no":
        return `${who(message.role)} answered: "No"`;
      case "chat.dontKnow":
        return `${who(message.role)} didn't know the answer.`;
      case "chat.requestBetter":
        return `${who(message.role)} asked for a better answer.`;
      case "chat.askToClarify":
        return `${who(message.role)} asked for a clearer question.`;
      case "chat.invalidMessage":
        return `${who(message.role)} didn't accept that message. Write only about the characters, and don't ask for the name.`;
      case "event.turnStarted":
        turn = message.params.side;
        return `Turn ${message.params.turnNumber}: ${turn === "player" ? "yours" : `${rival}'s`}.`;
      case "event.guessed":
        return `${who(message.params.side)} guessed ${message.params.character}. ${message.params.correct ? "Right!" : "Wrong."}`;
      case "event.rivalMovedCards":
        return movedCards(rival, message.params.lowered, message.params.raised, message.params.upCount);
      case "event.ended":
        if (message.params.reason === "reported") return reportLine(game);
        return endLine(message.params.winner, message.params.reason, who);
    }
  });
}

/** Kind to who was reported, because nobody has checked the report. */
function reportLine(game: GameMessage): string {
  const rival = rivalOf(game);
  const why =
    game.view.result?.reportedBy === "rival"
      ? `${rival} reported you and left the game. We're sorry that it ended this way.`
      : `You reported ${rival}.`;
  return `${NOBODY_WON} ${why}`;
}

function endLine(winner: Side | "none", reason: EndReason, who: (side: Side) => string): string {
  if (winner === "none") return `${NOBODY_WON} ${DRAWS[reason] ?? ""}`.trimEnd();
  const loser = who(otherSide(winner));
  const why: Partial<Record<EndReason, string>> = {
    surrender: ` ${loser} gave up.`,
    claimed: ` ${loser} stopped playing.`,
  };
  return `The game has ended. ${who(winner)} won!${why[reason] ?? ""}`;
}

const NOBODY_WON = "The game has ended, and nobody won.";
const DRAWS: Partial<Record<EndReason, string>> = {
  abandoned: "You didn't finish it.",
  unknown_answers: `Somebody answered "I don't know" too many times.`,
  no_discards: "The rival lowered no card in several turns.",
  message_limit: "The chat is full.",
};
