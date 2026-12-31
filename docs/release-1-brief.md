# Guess Who: release 1 brief

**Status:** confirmed (2026-12-26), updated with the backend decisions (2026-12-28). See the [backend design](backend-design.md).

**Goal:** a finished, public portfolio game in Spanish, Portuguese and English. We build the MVP first, locally, and go online afterwards.

## Defaults proposed by the assistant

Accepted with the brief. They can still change.

1. **AI budget: $5 per month to start.** You asked for as close to $0 as possible, but the OpenAI API is paid. See [AI cost](#ai-cost).
2. **The 100-message limit counts both sides**, including clarifications and invalid messages. Tests will set the final number.
3. **Asking "Is it Katara?" counts as a guess.** The game asks you to confirm first.
4. **You don't have to discard a card** after an answer. You can raise or lower your own cards at any time.
5. **If the answers rule out all 24 characters,** the AI brings back the ones that fit best and keeps playing.
6. **If a player disconnects,** the rival can claim the win or keep waiting after 2 minutes. The same applies after 2 missed turns in a row when a timer is on. Before the start there is nothing to win: if the admin is gone for 2 minutes, the friend becomes the admin.
7. **Chats are deleted** when the room closes. An answer of the AI that somebody reports is kept for 30 days, encrypted.
8. **Each player's cards are in a different order,** so the rival's board shows how many cards are down but not which characters they are.
9. **"I don't know" answers are counted per player over the whole game,** not in a row. In AI games they don't count toward the 3-round draw.
10. **If OpenAI fails mid-game,** the server retries. If it still fails, the player chooses to continue with the simple rival or to come back within 24 hours. That game doesn't use up a daily game.
11. **Each step has its own clock** when a timer is on: asking, answering and lowering cards.
12. **Reloading the page** returns you to the same game, with your board and chat intact.
13. **Both sides can have the same character,** since each picks in secret.
14. **The order of work** at the end, including what counts as the MVP.

## How a game works

The same rules apply against a person and against the AI. [Call mode](#call-mode) changes some of them.

1. **Choose.** Both sides secretly pick one of the same 24 characters. The AI picks at random. The first turn is random and alternates in rematches. Against the AI, the game starts by itself. In a friend room, the admin starts it once both have chosen, without a timer or countdown.
2. **Ask or guess.** On your turn, you ask a question in the chat or try to guess the character.
3. **Answer.** The other side answers in natural language without naming the character. The server blocks answers that contain the name. [Between friends](#between-friends), it is only yes, no or "I don't know".
4. **Accept or clarify.** Only against the AI or the simple rival. If the answer isn't good enough, you can ask for a better one up to 2 times. Then the game moves on.
5. **Discard.** You lower the cards you have ruled out.
6. **Guess or end the turn.** After the answer, you can also guess, whatever the number of cards still up. A wrong guess ends your turn.
7. **Talking outside the chat.** You can end your turn at any step of it, even without writing a question. This helps players who are in a call.

### Call mode

For friends who play during a call. The admin chooses it when creating the room, and it can't change later.

- There is no chat, no turns and no timer. Both players move their cards and guess whenever they want.
- You still see the rival's board live, and the server still checks the guesses.
- A wrong guess is shown to both players and has no other effect.

### Questions

Questions can be about how the character looks in the picture or about the story of the show. Against the AI, they don't have to be yes/no questions.

### When a player doesn't know the answer

- They can answer "I don't know". The other side keeps the turn and asks a different question.
- After 5 of these from the same player, that player sees a surrender button. Surrendering gives the win to the rival.
- After 10, the game ends in a draw.

### Guessing

- The server checks every guess. A correct one wins the game.
- After a wrong guess, the turn passes, except in call mode. You can raise cards again to review your assumptions.

### How a game ends

- **Win:** someone guesses correctly, the rival surrenders or gives up, or a player claims the win after the rival disconnects. In a friend game you can give up at any time, and it is the only way to leave.
- **Draw, any game:** a player answers "I don't know" 10 times.
- **Draw, AI games only:** the AI discards nobody for 3 of its turns in a row, the message limit is reached, or you don't finish the game.
- At the end, both characters and the full question history are shown. In AI games, answers that didn't match your character are marked.

## Modes

| | Against a person | Against the AI |
|---|---|---|
| **Access** | Anyone, including guests, by private link or code | Guests: 1 trial game. Signed in: 3 games per day. The simple rival has no limit. |
| **Chat** | [Ready-made questions and answers](#between-friends), without free text. Call mode has no chat. | Abuse and off-topic blocked |
| **Chat language** | Each player reads everything in their own | The player's language |
| **Names** | Optional nickname from a list of animals, "Guest" without one | Not applicable |
| **Leaving** | Giving up is a loss. If the connection is lost, see default 6. | Giving up is a loss. You can resume within 24 hours. After that, or if you start something else, it is a draw. The game uses one of the 3 daily games from the start. |
| **Pace** | Room creator picks no timer, 1, 2 or 5 minutes per turn | No timer |
| **Difficulty** | Not applicable | One level in the MVP; more after testing |

### Between friends

Children and adults could play together, so two people never write to each other (changed 2026-12-30).

1. One person chooses a question from a list, by topic. The other one answers yes, no or "I don't know".
2. The nicknames come from a list too, and nobody sees the name of an account.
3. The forms say: "Play only with somebody you know."

## The simple rival

The scripted rival of the frontend moves to the server as a backup. It plays when the AI fails, when the daily AI budget runs out, or when a person has used their AI games. It costs nothing and has no limit. The screen always says which rival is playing.

## How the AI plays

We use a low-cost OpenAI model. It has two separate jobs:

| Job | What it knows | What it returns |
|---|---|---|
| **Answering you** | Its own character and the chat | An answer, or a request for a clearer or different question |
| **Playing its turn** | The 24 characters, its questions and your answers. **Never your character.** | Its next question or guess, and the characters it discards |

- **Rechecking:** each round it reviews all 24 characters against every answer so far. It can bring cards back up after a mistake.
- **Discarding:** it aims to discard at least one character each round. If it can't, that round counts toward the 3-round draw.
- **Guessing:** it guesses when one character is left. The server checks the guess.
- **What it knows:** it starts with only the names of the character and the series. We measure its answers and add facts, the picture or wiki text only where it fails.
- **Checks:** the server validates everything the AI returns, such as whether a discarded character is really in the list.

### What a person reads before it

Children may play, so a dialog comes before the first game against the AI (added 2026-12-30). It says:

1. This rival is an AI made by OpenAI, which receives what you write.
2. Don't write personal data, such as your full name, your phone number or where you live.
3. If you are under 18, ask your parents first.

Nobody asks for the age or for an email, and the simple rival is always there instead.

Two pages explain the rest, one about privacy and one for parents, in the three languages (added 2026-12-31). They are drafts until a lawyer checks them.

### When the AI asks for another question

| Your message | What happens |
|---|---|
| Unclear or too broad | It asks you to be more specific |
| Fair, but it doesn't know the answer, such as "is she brave?" | It says it can't answer that and asks for a different question. This isn't an invalid try. |
| Off-topic, abusive, or asking for the name | Fixed reply. After 3 of these in one turn, the turn passes. |

## AI cost

The starting candidate is GPT-6 Luna: $0.10 per million input tokens and $0.50 per million output tokens ([OpenAI pricing](https://developers.openai.com/api/docs/pricing), checked on 2026-12-26).

| | Estimated cost |
|---|---|
| Typical game, 40 AI calls | $0.04 |
| Long game, 100 AI calls | $0.11 |
| $5 per month | About 120 typical games, or 4 per day |

This assumes 8,000 input and 500 output tokens per call. Real tests will replace these numbers.

**The per-user limit doesn't protect the budget by itself.** One person playing 3 typical games every day would cost about $3.60 a month. We also need a daily limit for the whole app. When it is reached, new games offer the simple rival until the next day, and games already started can finish.

Tests before setting the final limits:

- Number of messages and turns in a normal game
- Cost per game
- How often the AI answers, discards or guesses wrongly, in all three languages

## Characters

- Avatar: The Last Airbender is the only set in release 1.
- Each game draws 24 random characters, so games differ. Both players always get the same 24.
- They are drawn from a reviewed pool of about 60 to 80 characters, not from the whole API (confirmed 2026-12-26). On 2026-12-26 the API returned 497 entries, 483 with a picture link. A sample of 24 included groups ("Ember Island Players"), duplicates ("Toph Beifong (games)"), unnamed extras ("Pet shop owner") and characters from the sequel series. Only 7 of 24 had an eye color and 5 of 24 a skin color.
- Each source API gets an adapter that converts its characters to one common format.
- Character data is stored by us, so games don't depend on a third-party API being online. Pictures still depend on the wiki until we have our own files. The owner reviews the questions of the AI tests instead of every fact (changed 2026-12-28).
- An automated test with a second, invented set proves that the game doesn't depend on Avatar.
- Start with the pictures linked by the API. The user may supply their own files later.
- The user confirmed that these pictures load in the current game, so its fetching code (`src/services/getCharacters.ts`) can be reused as the base of the Avatar adapter.
- The pictures can also be used on 3D cards: on 2026-12-26 the image server answered one test request with permission for any site (`access-control-allow-origin: *`). It had refused earlier automated downloads (error 403), so the game needs a fallback card with the name when a picture fails to load.

## Look and feel

- The board is a real 3D scene that must run well on phones.
- Chat and menus are regular UI.
- You can always see the rival's board from behind, with a count of the cards still up. It works the same way against a person or the AI.
- The rival's cards fall and rise live, but the characters on them are never shown. The server only sends which positions are up or down.
- Chosen direction: a light interface beside a painted scene that mixes 3D and 2D. It is built in `apps/web/src/app/` and `apps/web/src/scene/`, and `design/system.md` describes its rules.
- On phones and small tablets, the board fills the screen. A button opens the chat and all other controls, and another closes them. The open chat also covers the whole screen, in portrait and landscape.
- A lowered card is never enlarged, even if the mouse stays on it.
- Animations respect the device's reduced-motion setting.

## Accounts

- Sign in with Google, GitHub or an email link.
- The game and its login emails use a subdomain of a domain you own.
- An account stores name, language and win/loss stats.
- There are no payments. Limits belong to a plan, so a paid one can be added later.

## Risks

| Risk | Protection |
|---|---|
| AI cost | Limits per game, per user and for the whole app, plus a hard monthly limit in OpenAI. That limit can overshoot slightly. |
| Using the AI as a chatbot | It only gets game context, off-topic messages get a fixed reply, and answers are short and checked. |
| Tricking the AI through chat | Your messages are treated as game text, not instructions. The turn-playing job doesn't know your character, and the server decides who wins. |
| The AI revealing its character | The server blocks answers containing the name. Tests will include attempts to extract it. |
| Repeated guest trials | Bot check, plus limits per device and network. This reduces abuse but can't fully stop it. |
| Abusive chat | Private rooms only, and no free text between people. |
| Private data | Little is stored, and chats are deleted when the room closes. Players are told that OpenAI receives the messages of AI games, that it can keep them for up to 30 days, that we can read the answers that they report, and what a friend can see. The server refuses emails, phone numbers, links and usernames before OpenAI receives them. |
| Copyright | Unofficial fan notice, credits, removal contact and no monetization. **The risk remains**, and must be revisited before charging for anything. |

## Not in release 1

- Public matchmaking
- Payments
- Saved game history and replays
- More character sets
- Free text between people

## Order of work

**Done:** visual design, game rules, the Avatar set and the 3D board, with a scripted rival in the browser.

**MVP, running locally**

1. Backend: AI games and friend rooms, then accounts and limits. See the [tasks](../odd/tasks/backend-mvp.md).
2. The missing screens, and the connection of the web app with the server

**Before going public**

3. Hosting, security check and launch

## Still open

- **Hosting:** Railway, Fly.io or an own server. The server is a normal container, so all of them work.
- **Subdomain:** needed before launch.
- **Final limits:** messages per game and AI games per day, after testing.
- **How good the AI must be:** decided with the first results of its tests.
