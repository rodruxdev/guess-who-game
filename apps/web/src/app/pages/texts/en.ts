import { RESUME_HOURS } from "@whox-that/core/game";
import {
  ADULT_AGE,
  AI_COUNT_DAYS,
  DAILY_AI_GAMES,
  EMAIL_DAYS,
  GUEST_AI_GAMES,
  GUEST_COUNT_DAYS,
  GUEST_DAYS,
  LIMIT_MINUTES,
  LINK_MINUTES,
  OPENAI_DAYS,
  REPORT_DAYS,
  ROOM_MINUTES,
  SESSION_DAYS,
} from "../../numbers";
import type { Texts } from "./types";

const COLUMNS = ["What", "Why", "Until when"] as const;
const WITH_ACCOUNT = "Until you delete the account.";

export const en: Texts = {
  draft: "This text is a draft. A lawyer hasn't checked it yet.",
  lastChange: "Last change:",
  toGame: "Go to the game",
  languages: "Language",
  contact: { title: "Contact", write: "Write to us:", nobody: "There is no contact address yet." },
  privacy: {
    title: "Privacy",
    lead: "What this game knows about you, why, and for how long. One person makes this game, as a personal project.",
    sections: [
      {
        title: "In short",
        blocks: [
          [
            "You can play without an account. The game doesn't ask for your name or your age.",
            "There are no ads, we don't sell data, and the game doesn't follow you on other sites.",
            "If you play against the AI, a company called OpenAI receives what you write. Don't write personal data there.",
            "If you have an account, you can delete it whenever you want.",
          ],
        ],
      },
      {
        title: "In your browser",
        blocks: [
          "Cookies are small notes that a site leaves in your browser. Ours only make the game work, and no other site receives them.",
          {
            columns: COLUMNS,
            rows: [
              [
                "A cookie with a secret number",
                "If you play without an account, it tells our server which game is yours.",
                `${GUEST_DAYS} days after the last game or room that you start or join.`,
              ],
              [
                "The cookies of your account",
                "They say that you are signed in.",
                `Until you sign out, or up to ${SESSION_DAYS} days after your last visit.`,
              ],
              [
                "Some cookies of a few minutes, while you sign in",
                "They check that the browser that finishes is the one that started.",
                `${LINK_MINUTES} minutes at most.`,
              ],
              [
                "Your language, your last nickname, and that you have read the notice about the AI",
                "So the game doesn't ask you again.",
                "Until you delete the data of this site in your browser.",
              ],
            ],
          },
        ],
      },
      {
        title: "On our server, while you play",
        blocks: [
          "Your internet address, or IP, is a number that every site sees when you visit it. We don't save it, and we don't save your email. In their place we save codes, and nobody can find the address or the email from them without our secret key.",
          {
            columns: COLUMNS,
            rows: [
              [
                "Your game: the cards, the characters, your nickname, and the chat with all that you write",
                "So you can go on if you close the page or lose the connection.",
                `About an hour after the end. A game that you leave ends by itself after ${RESUME_HOURS} hours. With a friend, ${ROOM_MINUTES} minutes after the game ends or after you both leave.`,
              ],
              [
                "How often you start games, join rooms or ask for links to sign in, with those codes",
                "To stop somebody who does it too many times.",
                `${LIMIT_MINUTES} minutes.`,
              ],
              [
                "How many games you start against the AI, with the code of your internet address",
                "Each person and each home has a limit.",
                `${AI_COUNT_DAYS} days. Without an account, your own count stays for ${GUEST_COUNT_DAYS} days.`,
              ],
            ],
          },
          "If you play with a friend, they see your nickname and what you do in the game. They don't see your email or the name of your account.",
        ],
      },
      {
        title: "What stays after a game",
        blocks: [
          {
            columns: COLUMNS,
            rows: [
              [
                "One line for each finished game: when it ended, the kind of rival, the language, who won, why, the turns and, against the AI, numbers such as what it cost",
                "To know how much people play and what the AI costs.",
                "It has no time limit. Nothing in it says who played.",
              ],
              [
                "An answer of the AI that you report, with your question, the character of the AI and the date",
                "So we can read it and see if the AI was wrong.",
                `${REPORT_DAYS} days. It is encrypted: without our secret key, nobody can read it.`,
              ],
            ],
          },
        ],
      },
      {
        title: "If you make an account",
        blocks: [
          "There is no password. You sign in with a link that we send to your email or, if the game has the button, with Google or GitHub.",
          {
            columns: COLUMNS,
            rows: [
              ["A code made from your email. We don't save the email.", "To find your account when you come back.", WITH_ACCOUNT],
              [
                "From Google or GitHub, only your first name and your number there",
                "To show you your name, and to find your account.",
                WITH_ACCOUNT,
              ],
              ["How many games you have won, lost and drawn", "To show it to you.", WITH_ACCOUNT],
              [
                "The language of your browser and the day when you made the account",
                "The game doesn't use them yet.",
                WITH_ACCOUNT,
              ],
              [
                "One line for each browser where you are signed in. It doesn't say which browser it is.",
                "So you don't have to sign in each time.",
                `Until you sign out there, or up to ${SESSION_DAYS} days after your last visit.`,
              ],
              [
                "A code of each link that we send, with the code of your email",
                "So a link works only once.",
                `The link works for ${LINK_MINUTES} minutes. We delete its code when you use it, or about an hour later.`,
              ],
            ],
          },
        ],
      },
      {
        title: "Who else receives something",
        blocks: [
          "These are all of them:",
          {
            columns: ["Who", "What they receive", "Why"],
            rows: [
              [
                "OpenAI, if you play against the AI",
                "What you write, the questions and answers of that game, and a code for you that means nothing outside this game. We don't send your name, your email or your internet address.",
                `The AI is theirs. It can keep this for up to ${OPENAI_DAYS} days, to look for abuse.`,
              ],
              [
                "The service that sends our emails, if you ask for a link",
                "Your email and the link.",
                `To send it to you. It can keep a copy for some time, such as ${EMAIL_DAYS} days.`,
              ],
              [
                "Google or GitHub, if you sign in with them",
                "That you sign in to this game.",
                "They tell us your name and your email. We only save what the table above says.",
              ],
              [
                "The Last Airbender API and the Fandom wiki",
                "Your internet address and which browser you use, as any site that you visit.",
                "The game takes the pictures of the characters from there.",
              ],
              [
                "Google Fonts",
                "The same: your internet address and which browser you use.",
                "The game takes the shape of its letters from there. This page doesn't.",
              ],
              [
                "The companies where our server and its data are",
                "All that our server receives and saves goes through their computers.",
                "The game needs a computer that is always on. We haven't chosen them yet.",
              ],
            ],
          },
        ],
      },
      {
        title: "The notes of our server",
        blocks: [
          "The server writes down what it was asked for, when, how long it took and if it failed. It also counts things, such as how many games start. With this we know if the game works. A service called Grafana can receive these notes, to draw charts with them.",
          "They never have what you write, your nickname, your email, your internet address, your cookies or the code of a room.",
          "We don't know yet for how long they stay, because we haven't chosen where the server will be.",
        ],
      },
      {
        title: "What you can do",
        blocks: [
          [
            "Play without an account, or against the simple rival, which sends nothing to OpenAI.",
            'Sign out or delete your account. On the home screen, choose your name or "Your account", and then "Sign out" or "Delete my account".',
            "If you delete it, your account and your results go away, and nobody can bring them back. An open game goes away by itself, about a day after your last move. The lines of the finished games stay, because nothing in them says that they are yours.",
            "Deleting the account doesn't delete what OpenAI or the service of the emails already have. They keep it for the time that this page says.",
            "Delete the data of this site in your browser. Then you are somebody new here, and you lose a game that you left open without an account.",
            "Write to us, with the address below.",
          ],
        ],
      },
    ],
  },
  parents: {
    title: "For parents",
    lead: "What this game is, what your child can do in it, and what you can do.",
    sections: [
      {
        title: "What the game is",
        blocks: [
          "Each player has a secret character of the series Avatar: The Last Airbender. You ask questions, lower the cards that don't fit, and guess the character of the other one.",
          "It is an unofficial fan project, made by one person. There is nothing to buy, and there are no ads.",
          "Your child can play with a friend, against an AI, or against a simple rival that isn't an AI.",
        ],
      },
      {
        title: "With a friend, nobody can write",
        blocks: [
          "Children and adults could play together. So two people have no open chat, only lists that we have made:",
          [
            "The questions are already written.",
            'The answers are "Yes", "No" and "I don\'t know".',
            "The nicknames are animals. Nobody sees the name of the account of another person.",
          ],
          "So nobody can send your child a message, a link or a photo through the game.",
          "Two people meet with the code of a room, which one of them sends to the other. There is no list of players or of rooms. But the game doesn't know who has the code, so play only with somebody you know.",
        ],
      },
      {
        title: "On a call",
        blocks: [
          "Two friends can also play while they talk on a call. That call isn't part of the game: they use a phone or another app. We can't hear it, and we can't protect your child there. Play like this only with somebody you know.",
        ],
      },
      {
        title: "Against the AI",
        blocks: [
          `This rival is an AI made by a company called OpenAI. Here your child writes freely, and OpenAI receives it. It can keep it for up to ${OPENAI_DAYS} days, to look for abuse.`,
          "If a text has an email, a phone number, a link or a username, the game stops it before OpenAI receives it. But it doesn't notice this:",
          ["The name of a person or of a school.", "Where somebody lives.", "A number written with words."],
          "Nobody reads an answer of the AI before your child does, and it can be wrong. Next to each answer there is a button to report it to us.",
          `Without an account, there is ${GUEST_AI_GAMES} game against the AI. With an account, there are ${DAILY_AI_GAMES} each day.`,
        ],
      },
      {
        title: "The simple rival",
        blocks: [
          "The simple rival isn't an AI. It only says sentences that we have written, and nothing goes to OpenAI. It has no limit of games.",
        ],
      },
      {
        title: "Accounts",
        blocks: [
          "Your child can play without an account. An account gives more games against the AI, and keeps how many games were won, lost and drawn. It needs an email or, if the game has the button, Google or GitHub. We don't save the email, only a code made from it.",
        ],
      },
      {
        title: "What nobody checks",
        blocks: [
          `The game doesn't ask how old a person is, and it doesn't check that their parents agree. It only asks anybody under ${ADULT_AGE} to ask their parents first: before the first game against the AI, and when they sign in.`,
        ],
      },
      {
        title: "What you can do",
        blocks: [
          [
            "Play together, or look at the screen while your child plays.",
            'Choose "Play against the simple rival".',
            "Tell your child not to write names, the school or where you live.",
            'Delete the account. On the home screen, choose the name or "Your account", and then "Delete my account".',
            "Write to us, with the address below.",
          ],
        ],
      },
    ],
  },
};
