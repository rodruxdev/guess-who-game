# Your own element symbols

Put `water`, `earth`, `fire` and `air` here, as PNG or SVG with a transparent background.
The game uses their shape and paints it in the color each place needs.
An element without a usable file keeps the game's own symbol.

These files are ignored by git and left out of the production build, so they only show
up with `npm run dev`. Only publish pictures that you have the right to distribute.

While these files are in use, the home page names their author. Change the name and the link
in `src/scene/symbolCredit.ts` if you use someone else's pictures.
