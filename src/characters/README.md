# Characters

Character sets in one common format, independent of React and of any single source.

```ts
const adapter = createAvatarAdapter();
const { characters } = await adapter.loadSet(); // local file, no network
const drawn = drawCharacters(characters, 24, Math.random);
const { characters: cards, failures } = await adapter.resolvePictures(drawn);
```

A card whose `pictureUrl` is `null` has no picture: show its name instead.
A link can still fail to load in the browser, so the UI must handle that too.

## Reviewing the Avatar pool

The pool is `avatar/pool.json`. In each entry, `toReview` lists the attributes that
didn't come from the API and were filled in from general knowledge of the series.

1. Search for `"reviewed": false`.
2. Compare the attributes named in `toReview` with the picture. Correct them, or write `"unknown"`.
3. Set `"toReview": []` and `"reviewed": true`. The tests fail if the two disagree.

`"unknown"` means nobody knows yet. An empty list means the character has none.

## When a picture is broken

If the picture server has no real picture for a character, add `"useNameCard": true` to its
entry in `avatar/pool.json`. The card then shows the name, and nobody asks for the picture.
All 76 links were checked on 2026-12-27; only Yugoda's was broken.

## Adding a set

Write an adapter that implements `CharacterSetAdapter`. `testing/inventedAdapter.ts` is a small example.
