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

If the picture server has no real picture for a character, remove its entry from `avatar/pool.json`.
All links were checked on 2026-12-27, and the only character with a broken one was removed.

## Adding a set

Write an adapter that implements `CharacterSetAdapter`. `testing/inventedAdapter.ts` is a small example.

A question that names a character counts as a guess, and `characterNames.ts` decides which words name one.
If the names of the set have everyday words, such as "painted" in "The Painted Lady", list them next to
the adapter, as in `avatar/commonWords.ts`, and add the list to `characterNames.ts`.

The AI can't write a name in another form either, such as "hpoT", and `findName.ts` looks for them.
For a new set, add its other names, such as "Blue Spirit", as in `avatar/otherNames.ts`. If a name with an "s",
or backwards, is an everyday word, such as "boulders", add it as in `AVATAR_FALSE_FORMS`.
