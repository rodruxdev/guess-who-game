# Design system: Guess Who

The user chose the look of their portfolio, `../rodruxdev.github.io`, as the source for the web app. The 3D scene keeps the element colors already used in this repo.

The old light-blue page palette (`#bae6fd` in `tailwind.config.js` and `apps/web/src/index.css`) and the Outfit font are being replaced at the user's request. Do not use them in new designs.

The numbers 01 to 04 are design mockups. 04 became the app, and none of them is in the repository anymore. Where this page and the app differ, the app is right.

Rows marked **derived** are not in any source. They are shades of the source colors, used for depth, lighting, quiet text or borders.

## Colors: web app

Source: `../rodruxdev.github.io/src/styles/globals.css`

| Token | Value | Use |
| --- | --- | --- |
| `--blue` | `#0c45ad` | Solid blocks with white text: your turn, your messages, second action |
| `--orange` | `#ff702e` | Solid blocks with black text: main action, the AI's turn. Also accents on slate |
| `--white` | `#e9e6e9` | Text on slate, paper surfaces |
| `--black` | `#060b10` | Text on orange and paper, captions |
| `--background` | `#1e3242` | Page and panels |

## Colors: 3D scene

Source: `tailwind.config.js`. The config names are in brackets.

| Token | Value | Use |
| --- | --- | --- |
| `--water` | `#3D5BB4` | Water motif, water tiles (`dark-blue`) |
| `--earth` | `#2D735F` | Earth motif, earth tiles (`green`) |
| `--fire` | `#B5422D` | Fire motif, fire tiles, painted wood (`red`) |
| `--air` | `#F0CD78` | Air motif, air tiles, gold trim (`yellow`) |
| `--wood` | `#C99765` | Trays, scroll rods (`brown`) |

## Colors: derived

| Token | Value | Use |
| --- | --- | --- |
| `--deep` | `#132430` | **Derived** from `--background`. Fields, phone status bars |
| `--raise` | `#27404f` | **Derived** from `--background`. AI messages, disabled buttons |
| `--muted` | `#b9c5cd` | **Derived** from `--white`. Labels and quiet text on slate |
| `--edge` | `#8fa1ad` | **Derived** from `--white`. Field and button outlines on slate |
| `--orange-hi` | `#ff9a68` | **Derived** from `--orange`. Small orange text on black |

Other derived values used in the artboards:

- Slate: `#3a5261` divider lines, `#4d6574` outline of a disabled button, `#9fb0bb` placeholder text, `#35566b` glow behind the fallback board.
- Error text: `#ffb493` on slate, `#9c2f12` on paper.
- Paper (02 only): `#d5d2d8`, `#cbc8cf` and `#b9b6bf` for shading and lines, `#3f505c`, `#566773`, `#5a6b77` and `#8d99a1` for quiet text and outlines.
- Wood: `#e2b17d`, `#8a5a34`, `#6f4a2a`, `#5b3719`, `#3a2114`.
- `#ffffff` for text on blue and for the focus ring on slate.
- Lighting, stone, skin, hair, clothes and sky inside the 3D scene and the portraits are illustration colors. They are not UI tokens.

### Contrast

Calculated with the WCAG formula.

| Pair | Ratio | Use it for text |
| --- | --- | --- |
| White `#ffffff` on `--blue` | 8.5 | Yes |
| `--white` on `--blue` | 6.9 | Yes |
| `--black` on `--orange` | 7.2 | Yes |
| `--white` on `--background` | 10.7 | Yes |
| `--muted` on `--background` | 7.5 | Yes |
| `--orange` on `--background` | 4.8 | Yes |
| `--blue` on `--white` | 6.9 | Yes |
| `--edge` on `--background` | 5.0 | Outlines and controls |
| `--blue` on `--background` | 1.6 | **No.** Decoration only, never text or a meaningful border |

## Typography

Source: `../rodruxdev.github.io/src/styles/globals.css`

| Token | Value | Use |
| --- | --- | --- |
| `--font` | `'Chakra Petch', 'Segoe UI', system-ui, sans-serif` | Everything |

- The portfolio declares `'Chakra Petch', sans-serif`. The two middle fallbacks are added here because the artboards cannot load a web font. The real app should load Chakra Petch.
- Weight is 500 everywhere. Headings are uppercase. Size, position and color blocks make the hierarchy, not weight.
- The portfolio's body text is 14px on phones and 21px from 600px. Its small headings are 18px and 28px.
- **Derived** sizes for the app, where more must fit on the screen: 13px notices, 15px labels, 16px body, 18 to 20px lead text, 26px panel titles, 36 to 40px screen titles, 62 to 104px game title.
- Names on the drawn tiles use weight 700, because they are read at an angle inside the 3D scene.

## Spacing

The portfolio uses 5, 10, 15, 20, 30, 40, 50 and 60px. Source: `../rodruxdev.github.io/src/styles/*.module.css`

**Derived** app scale, on a 4px grid:

| Token | Value | Use |
| --- | --- | --- |
| `--s1` | `8px` | Inside a control |
| `--s2` | `16px` | Between related items |
| `--s3` | `24px` | Between groups |
| `--s4` | `32px` | Panel padding |
| `--s5` | `48px` | Between sections |

Touch targets are at least 44px high.

## Radius

Mix one or two large corners with small ones. This is the portfolio's signature.

| Shape | Value | Source |
| --- | --- | --- |
| Button | `8px` | `../rodruxdev.github.io/src/styles/ContactButton.module.css` |
| Phone frame | `40px 20px 30px 20px` | `../rodruxdev.github.io/src/styles/Experience.module.css` |
| Desktop frame | `60px 40px 50px 40px` | `../rodruxdev.github.io/src/styles/Experience.module.css` |
| Title frame | `30px 50px 20px 45px` | **Derived**, same mix |
| Dialog | `40px 12px 40px 12px` | **Derived**, same mix |
| Bottom dock | `60px 12px 60px 12px` | **Derived**, same mix |
| Tile | `16px 6px 16px 6px` | **Derived**, same mix |

Frames are 3px thick on phones and 5px from 600px. Source: `.blue-border` and `.orange-border` in `../rodruxdev.github.io/src/styles/globals.css`. Dialogs use 4px.

## Shadows

The portfolio defines no shadows, and flat color blocks do that work. In the app, only the paper scroll in 02 has a **derived** shadow: `0 18px 40px rgba(6,11,16,.5)`. Text placed over the 3D scene gets a dark gradient behind it, plus `0 1px 8px rgba(6,11,16,.9)`.

## Motion

| Token | Value | Source |
| --- | --- | --- |
| `--ease` | `cubic-bezier(0.4, 0.2, 0.2, 1)` | `apps/web/src/index.css` |
| `--flip` | `0.5s` | `apps/web/src/index.css`, `.card` |
| `--wipe` | `0.4s ease-in-out` | `../rodruxdev.github.io/src/styles/ContactButton.module.css` |

- A tile falls on its hinge in 0.62s with one small bounce and rises in 0.48s (**derived** from `--flip`).
- The rival's tiles fall one after another, 90ms apart.
- Moving between screens turns the camera for 1.3s.
- With `prefers-reduced-motion: reduce`, every change jumps to its end state and nothing loops.
- Rendering stops in hidden tabs. If the device is slow, the scene first drops to pixel ratio 1 and then stops its ambient motion.

## Component rules

- **Main action:** orange block, black text, 8px corners, 48px high. Show one per step. When an action can lose something, such as leaving or surrendering, the safe choice is the orange one and comes first.
- **Second action:** blue block with white text, or a 2px `--edge` outline.
- **Quiet action:** plain text with a 2px orange underline (blue on paper).
- **Hover:** the portfolio's diagonal wipe, only on devices that hover.
- **Disabled:** `--raise` fill, `--muted` text, and a sentence nearby that says why.
- **Focus:** 3px outline, white on slate and blue on paper.
- **Turn status:** always in words. Blue block for you, orange block for the AI. In 02 the paper has a blue or orange line instead.
- **Messages:** yours are blue on the right. The AI's are neutral on the left with an orange edge. Game notes are centered.
- **Large asymmetric shapes:** one or two per screen. Do not put one card inside another.
- **Tiles:** a raised blue frame with the character and name on the front, and one of the four motifs on the back. The rival's frame is orange and never shows a character.
- **Motifs:** a wave under a moon for water, a square key spiral for earth, a layered flame for fire, and three curls for air. They are original drawings. Do not replace them with the show's emblems.

## Light theme (04)

Used by the app. The source tokens above keep their values and change role. The dark rules above still apply to 01, 02 and 03.

| Token | Value | Role in the light theme |
| --- | --- | --- |
| `--blue` | `#0c45ad` | Main color: your turn, your messages, the send button, links, focus ring, dialog frame |
| `--orange` | `#ff702e` | The single main action of a step, with black text. Also the frame around the AI's turn |
| `--white` | `#e9e6e9` | The AI's messages, disabled buttons |
| `--black` | `#060b10` | Text |
| `--paper` | `#fdfbf8` | **Derived** from `--white`. Panels and dialogs |
| `--surface` | `#f3f0f1` | **Derived** from `--white`. The message field when it is closed |
| `--line` | `#d3cdd4` | **Derived** from `--white`. Divider lines, outline of a closed field |
| `--edge` | `#75818c` | **Derived** from `--background`. Outlines of fields and buttons. Replaces the dark `--edge` |
| `--muted` | `#4d5a66` | **Derived** from `--background`. Labels and system lines. Replaces the dark `--muted` |
| `--err` | `#9c2f12` | Error text, same shade as on paper in 02 |

Also derived: `#ffffff` in open fields, `#5b6772` placeholder text, `rgba(206,224,236,.78)` behind dialogs.

| Pair | Ratio |
| --- | --- |
| `--black` on `--paper` | 19.1 |
| `--black` on `--white` | 16.0 |
| `--muted` on `--paper` | 6.8 |
| `--muted` on `--white` | 5.7 |
| White on `--blue` | 8.5 |
| `--black` on `--orange` | 7.2 |
| `--blue` on `--paper` | 8.2 |
| Placeholder `#5b6772` on `--surface` | 5.1 |
| Placeholder and disabled icon `#5b6772` on `--white` | 4.7 |
| `--err` on `--paper` | 7.2 |
| `--edge` on `--paper`, outlines only | 3.9 |
| `--orange` on `--paper`, frames only, never text | 2.7 |
| Ink on tile name band | 13.0 |

### Chat rules

- All interaction is in one panel: 420 to 470px on the right on desktop, the whole screen on phones and small tablets. Only the tiles respond inside the scene.
- Your messages are blue on the right. The AI's are `--white` on the left, with one square avatar per group. Game notes are centered, 14px, without a bubble.
- The composer is one field, 8px radius, with a 44px square send button (5px radius) inside it. It grows up to 128px. Enter sends and Shift+Enter adds a line.
- With a friend there is no composer: see "Games with a friend".
- Quick replies sit directly above the composer, 44px high, 6px radius. Orange marks the main one.
- When the field is closed, its placeholder says why.
- **Corners: the user prefers small ones in this direction.** This replaces the Radius section above for 04 only.

| Element | Radius |
| --- | --- |
| Panel edge, turn header | `0` |
| Buttons, quick replies, list cards | `6px` |
| Send button, thumbnails | `5px` |
| Composer, dialogs, home title frames | `8px` |
| Messages | `8px`, with `2px` or `3px` where messages of one group meet |

- No pill shapes and no large asymmetric curves in the panel. The home title keeps its two overlapping frames.

### Games with a friend

- **Clock of a step:** next to the turn, 15px, in the colors of the header: "0:42 left". In the last 15 seconds it has other words, more weight and a solid block with 5px corners: `--black` with white text, or `--paper` with `--black` text on a blue header. It never blinks.
- **A time that is over**, on a small screen with the chat closed: the same block, for 8 seconds, in the place of the text about the step. Nothing covers the cards, and the board keeps its size.
- **On a call** nobody has the turn, so the header has no color, only a `--line` border. The guesses and the buttons are next to the board, or under it on a portrait phone, where the list always has the same height. "Make a guess" is the orange button.
- **Notice over the board:** one centered line at the top, on `--paper`, with text and a 2px frame in `--err`. Only for a lost connection, or while the chat is closed, for a refused action or a dialog that closed because the turn was over. It covers some cards, so news never goes there.
- **The friend is away:** a strip under the turn, on `--paper`, with a 3px `--orange` line under it. "Claim the win" is an outline button. The same strip, without a button, says that the friend can win because you missed two turns.
- **Questions:** in the place of the composer, the topics and the questions of the chosen one. The board stays in sight on a desktop.
  - The topics are 44px high, 6px radius, and the chosen one is solid `--blue`. They wrap on a desktop. On a small screen they are one line that scrolls sideways, with the chosen one in the middle and its neighbours cut, so nobody misses that there are more.
  - The questions are white rows with a 1px `--edge` outline and 6px radius, 15px, at least 44px high. They have two columns on a phone on its side. None is orange, because no question is the main one.
  - A question that you have already asked has its answer on the right, in words, on `--white` with 5px radius.
  - The list has the same height in every topic, so nothing moves under the mouse. The last message always stays visible over it.
- **Answers:** three outline buttons of the same width, 48px high, right under the question. None is orange.
- **After an answer**, the text about the step starts with it: "Dolphin answered "No". Lower the cards that don't fit."

### The account

- **Its button** is at the top of the home screen, on the right: an outline button with "Sign in", the name, or "Your account". A long name is cut.
- **What has just happened**, such as "You are signed in.", is one line over the buttons of the home screen: bold, with a 4px `--blue` line on its left.
- **Signing in:** "Send me a link" is the orange button. The other ways are outline buttons under the email, with words and no logo.
- **The results** are a table without a frame: numbers on the right, a 2px `--edge` line under the titles and 1px `--line` ones between the rows.
- **Deleting the account** is a quiet button, away from the other two. Its dialog has "Keep it" first, in orange.

### The pages with only a text

Privacy and For parents. They have no board and no frame, only one column of 840px at most on `--paper`.

- **At the top:** the languages, as on the home screen, and a link to the game. While the text is a draft, a bold line says it, with a 4px `--orange` line on its left.
- **Text:** 16px, with 18px under the title. Titles in capitals, 36px and 24px.
- **Tables** have no frame, as the results of an account. Under 640px, each row is a block: its first cell in bold, and the name of the column before each of the others.
- **Links** look like the quiet action, and are 44px high.
- **Font:** the one of the system, because the page asks Google for nothing.
- **On paper**, the languages and the links to other pages aren't printed.

## Painted terrace scene (04)

Every value in this section is **derived** or an illustration color, not a UI token.

### Quadrants

Both boards have 6 columns and 4 rows, split into four quadrants of 3 by 2 tiles. The colors are the scene tokens, muted.

| Quadrant | Surface | Slot | From |
| --- | --- | --- | --- |
| Water, back left | `#5c7f9c` | `#456580` | `--water` |
| Fire, back right | `#b0644a` | `#8f4c38` | `--fire` |
| Air, front left | `#c99f50` | `#a37c38` | `--air` |
| Earth, front right | `#6b8a6c` | `#517053` | `--earth` |

- The color appears on the slots, the tile backs and the carved front edge, always with its motif. A slim wooden cross divides the board.
- **A quadrant says nothing about the characters in it.** Tile faces stay neutral.
- **Symbols in the app** are pictures by JorMxDos, in `apps/web/src/scene/symbols/symbol-files/`. Without a usable file, an element shows its brush motif from `apps/web/src/scene/symbols/symbols.ts`: a falling drop and two ripples for water, three balanced stones for earth, two flame tongues for fire, and a gust that carries a leaf for air. The same outlines are used on textures and in SVG. The motifs under Component rules still belong to 01, 02 and 03.
- **Carved edge:** a band with three motifs for each front quadrant (two on portrait phones), and a small medal with all four in the middle. A wooden boss marks the center of the cross.
- **Turn marker:** an ochre cloth (`#d9a441`) lies under the board of the side whose turn it is, for both players. The flat board without WebGL has a frame of the same color. Do not use a blue border around a board.
- **Frames:** natural wood for both players. Yours is pale (`#b98d5d`), the rival's is dark (`#7d553c`). Steps are `#c79d6b` and `#805a42`, base plates `#a67a4c` and `#664737`, inlays `#dcc08d` and `#a98257`.
- **Tile face:** 264 by 348, with a 238 by 214 picture window in a parchment mat (`#efe3c6`) and the name below. The name is as large as it fits, on one or two lines. Without a picture, the whole tile is a name card on a neutral ground (`#ddcfae`).
- **Steps:** on desktop and tablets each row stands 0.75 above the next one, so lowered tiles can be seen behind standing ones. Phones use 0.5, because more would make the tiles smaller.

### Painting

- **Source:** the painting code is in `apps/web/src/scene/paint/`: `sky.ts`, `textures.ts` and `drawings.ts`.
- **Ink:** `#3d302b`, a dark brown. Lines are 1 to 2.5px, taper and get thinner with distance. Hard edges have pen strokes and round shapes have an outline.
- **Paper:** a light grain is multiplied over the whole picture.
- **Washes:** thin layers with wandering edges and a darker rim, on visible paper.
- **Light:** late afternoon, always from the upper left. One hard shadow tint, `#b9a8ae`.
- **Setting:** an old eight-sided stone terrace on sheer rock, with flagstones, a worn inlaid ring, a masonry wall, worn railings, two wind-bent pines, shrubs and two plain cloth streamers. Four stone pillars carry bowls with water, fire, air and earth. Behind it are a low sun, washed peaks and lying mist. No buildings, and no emblems, places or props from a series. The small shelter on a peak in the 04 artboard is left out of the app for this reason.
- **Rival's platform:** 1.57 high, so your back row never covers the rival's cards.
- **Camera:** 20 degree field of view in the app, 22 in the artboard. On desktop the whole terrace floor is in view while playing. The rock below it may leave the screen, so the cards stay large.
- **No shared planes:** two surfaces never lie on the same plane. Parts are sunk into each other or have different heights. This prevents blinking.
- **Pixel ratio:** 1.5 to 2 on desktop. It is chosen once, at the start. A device that cannot draw the ambient frames in time stops them right after the start or between screens, never later during a game.

### Motion

- **Element drawings and streamers:** six or eight frames, 10 per second. The scene is drawn again only for a new frame, and not at all in hidden tabs.
- **Late scenery:** the board, terrace and open sky come first. Peaks, mist, trees and streamers fade in together in 0.7s.
- **Landing:** a lowered tile stirs up its quadrant's element for 0.82s, about 2.5 tiles wide, in front of the other tiles and with a pale edge: a splash, stones in dust, a tall flame, or a whirl with leaves.
- **Hover and focus:** the card grows to 1.18 in 0.15s. The real card and its target do not move. A lowered card is never enlarged.
- **A refused card:** it falls at the click, and rises again if the server refuses it, with the same motion as always. The text says why. The card has no mark while it waits.
- **Turn change:** the ochre cloth moves to the other board. The panel or status line says whose turn it is in words.
- **Loading:** the four element tiles fall and rise on a line, over the painted sky, until the board is ready. The menu works meanwhile.
- **Opening:** a brush paints the four elements for about 3.5s, once per load. Any click or key skips it.
- **Reduced motion:** no opening, no landing effects and no loops. The loading tiles stand still.

### Phones and small tablets

Full-screen mode applies up to 820px wide, and to phones on their side (up to 500px high and 1000px wide). Wider screens keep the split layout.

- **Board** is the default screen. It has one status line at the top and one button at the bottom. The button names the next step, such as "Read the answer", and counts unread messages.
- While you lower cards, **End turn** is the main button and the chat button is secondary.
- **Chat** covers the whole screen and holds all the interaction. Close, Escape and the device's Back action return to the board. The draft and the scroll position are kept.
- Accepting an answer closes the chat. The AI's question never opens it.
- The chat follows the visible viewport, so the keyboard does not cover the message field.

| Screen | Your board | Rival's board |
| --- | --- | --- |
| Portrait phone | 4 by 6, quadrants of 2 by 3 | Behind yours |
| Phone on its side | 6 by 4 | Beside yours |
| Small tablet, desktop | 6 by 4 | Behind yours |
