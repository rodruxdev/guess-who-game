# Guess Who: release 1 brief

**Status:** confirmed (2026-12-26)

**Goal:** a finished, public portfolio game in Spanish, Portuguese and English. We build a working MVP first and choose hosting afterwards.

## Defaults proposed by the assistant

Accepted with the brief. They can still change.

1. **AI budget: $5 per month to start.** You asked for as close to $0 as possible, but the OpenAI API is paid. See [AI cost](#ai-cost).
2. **The 100-message limit counts both sides**, including clarifications and invalid messages. Tests will set the final number.
3. **Asking "Is it Katara?" counts as a guess.** The game asks you to confirm first.
4. **You don't have to discard a card** after an answer. You can raise or lower your own cards at any time.
5. **If the answers rule out all 24 characters,** the AI brings back the ones that fit best and keeps playing.
6. **If a player disconnects,** the rival can claim the win or keep waiting after 2 minutes. The same applies after 2 missed turns in a row when a timer is on.
7. **Chats are deleted** when the room closes. Reported messages are kept for 30 days.
8. **Each player's cards are in a different order,** so the rival's board shows how many cards are down but not which characters they are.
9. **"I don't know" answers are counted per player over the whole game,** not in a row. In AI games they don't count toward the 3-round draw.
10. **If OpenAI fails mid-game,** the game pauses and retries. If it can't continue, it doesn't use up a daily game.
11. **Each step has its own clock** when a timer is on: asking, answering and clarifying.
12. **Reloading the page** returns you to the same game, with your board and chat intact.
13. **Both sides can have the same character,** since each picks in secret.
14. **The order of work** at the end, including what counts as the MVP.

## How a game works

The same rules apply against a person and against the AI.

1. **Choose.** Both sides secretly pick one of the same 24 characters. The AI picks at random. The first turn is random and alternates in rematches.
2. **Ask or guess.** On your turn, you ask a question in the chat or try to guess the character.
3. **Answer.** The other side answers in natural language without naming the character. The server blocks answers that contain the name.
4. **Accept or clarify.** If the answer isn't good enough, you can ask for a better one up to 2 times. Then the game moves on.
5. **Discard.** You lower the cards you have ruled out.
6. **Guess or end the turn.** After the answer, you can also guess, whatever the number of cards still up. A wrong guess ends your turn.
7. **Talking outside the chat.** You can end your turn at any step of it, even without writing a question. This helps players who are in a call.

Questions can be about how the character looks in the picture or about the story of the show. They don't have to be yes/no questions.

### When a player doesn't know the answer

- They can answer "I don't know". The other side keeps the turn and asks a different question.
- After 5 of these from the same player, that player sees a surrender button. Surrendering gives the win to the rival.
- After 10, the game ends in a draw.

### Guessing

- The server checks every guess. A correct one wins the game.
- After a wrong guess, the turn passes. You can raise cards again to review your assumptions.

### How a game ends

- **Win:** someone guesses correctly, the rival surrenders, or a player claims the win after the rival leaves.
- **Draw, any game:** a player answers "I don't know" 10 times.
- **Draw, AI games only:** the AI discards nobody for 3 of its turns in a row, or the message limit is reached.
- At the end, both characters and the full question history are shown. In AI games, answers that didn't match your character are marked.

## Modes

| | Against a person | Against the AI |
|---|---|---|
| **Access** | Anyone, including guests, by private link or code | Guests: 1 trial game. Signed in: 3 games per day |
| **Chat** | Abuse, links and spam blocked; off-topic allowed; mute and report | Abuse and off-topic blocked |
| **Chat language** | One per room, chosen by the creator and shown in the chat. Each player keeps their own UI language. | The player's language |
| **Leaving** | See default 6 | Resume within 24 hours, then it counts as a loss. The game uses one of the 3 daily games from the start. |
| **Pace** | Room creator picks no timer, 1, 2 or 5 minutes per turn | No timer |
| **Difficulty** | Not applicable | One level in the MVP; more after testing |

## How the AI plays

We use a low-cost OpenAI model. It has two separate jobs:

| Job | What it knows | What it returns |
|---|---|---|
| **Answering you** | Its own character and the chat | An answer, or a request for a clearer or different question |
| **Playing its turn** | The 24 characters, its questions and your answers. **Never your character.** | Its next question or guess, and the characters it discards |

- **Rechecking:** each round it reviews all 24 characters against every answer so far. It can bring cards back up after a mistake.
- **Discarding:** it aims to discard at least one character each round. If it can't, that round counts toward the 3-round draw.
- **Guessing:** it guesses when one character is left. The server checks the guess.
- **Character sheets:** the AI relies on a reviewed sheet for each character, covering the show's facts and a description of the actual picture.
- **Checks:** the server validates everything the AI returns, such as whether a discarded character is really in the list.

### When the AI asks for another question

| Your message | What happens |
|---|---|
| Unclear or too broad | It asks you to be more specific |
| Fair, but not covered by the character sheet, such as "is she brave?" | It says it can't answer that and asks for a different question. This isn't an invalid try. |
| Off-topic, abusive, or asking for the name | Fixed reply. After 3 of these in one turn, the turn passes. |

## AI cost

The starting candidate is GPT-6 Luna: $0.10 per million input tokens and $0.50 per million output tokens ([OpenAI pricing](https://developers.openai.com/api/docs/pricing), checked on 2026-12-26).

| | Estimated cost |
|---|---|
| Typical game, 40 AI calls | $0.04 |
| Long game, 100 AI calls | $0.11 |
| $5 per month | About 120 typical games, or 4 per day |

This assumes 8,000 input and 500 output tokens per call. Real tests will replace these numbers.

**The per-user limit doesn't protect the budget by itself.** One person playing 3 typical games every day would cost about $3.60 a month. We also need a daily limit for the whole app. When it is reached, new AI games pause until the next day, and games already started can finish.

Tests before setting the final limits:

- Number of messages and turns in a normal game
- Cost per game
- How often the AI answers, discards or guesses wrongly, in all three languages

## Characters

- Avatar: The Last Airbender is the only set in release 1.
- Each game draws 24 random characters, so games differ. Both players always get the same 24.
- They are drawn from a reviewed pool of about 60 to 80 characters, not from the whole API (confirmed 2026-12-26). On 2026-12-26 the API returned 497 entries, 483 with a picture link. A sample of 24 included groups ("Ember Island Players"), duplicates ("Toph Beifong (games)"), unnamed extras ("Pet shop owner") and characters from the sequel series. Only 7 of 24 had an eye color and 5 of 24 a skin color.
- Each source API gets an adapter that converts its characters to one common format.
- Character data is reviewed by hand and stored by us, so games don't depend on a third-party API being online. Pictures still depend on the wiki until we have our own files.
- An automated test with a second, invented set proves that the game doesn't depend on Avatar.
- Start with the pictures linked by the API. The user may supply their own files later.
- The user confirmed that these pictures load in the current game, so its fetching code (`src/services/getCharacters.ts`) can be reused as the base of the Avatar adapter.
- The pictures can also be used on 3D cards: on 2026-12-26 the image server answered one test request with permission for any site (`access-control-allow-origin: *`). It had refused earlier automated downloads (error 403), so the game needs a fallback card with the name when a picture fails to load.

## Look and feel

- The board is a real 3D scene that must run well on phones.
- Chat and menus are regular UI.
- You can always see the rival's board from behind, with a count of the cards still up. It works the same way against a person or the AI.
- The rival's cards fall and rise live, but the characters on them are never shown. The server only sends which positions are up or down.
- Chosen direction: a light interface beside a painted scene that mixes 3D and 2D. It is built in `src/app/` and `src/scene/`, and `design/system.md` describes its rules.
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
| Abusive chat | Private rooms only, message filter, rate limits, mute and report. |
| Private data | Little is stored, and chats are deleted when the room closes. Players are told that AI game messages are sent to OpenAI. |
| Copyright | Unofficial fan notice, credits, removal contact and no monetization. **The risk remains**, and must be revisited before charging for anything. |

## Not in release 1

- Public matchmaking
- Payments
- Saved game history and replays
- More character sets
- Chat translation

## Order of work

**MVP, running locally**

1. Visual design
2. Game rules and the Avatar set
3. 3D board
4. AI mode, then tests of cost, accuracy and game length
5. Human rooms and chat

**Before going public**

6. Choose hosting
7. Accounts and limits
8. Security check and launch

## Still open

- **Visual style:** a wooden tabletop, something inspired by Avatar's four nations, a clean modern toy, or another idea of yours. The design stage starts with three different proposals.
- **Hosting:** decided once the MVP works.
- **Subdomain:** needed before launch.
- **Final limits:** messages per game and AI games per day, after testing.
