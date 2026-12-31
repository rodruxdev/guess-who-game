import { type Attribute, type Character, conceptTruth, namesFor, valuesOf } from "../characters";
import { type GameView, mentions, type QuestionEntry } from "../game";
import { type Language, LANGUAGES, questionAbout, toWords } from "../shared";
import { claimTruth, groupsTruth } from "./facts";
import { PHRASES, shortAnswer, statement } from "./phrases";
import type { Rival, RivalContext, RivalMove, RivalReply } from "./rival";
import {
  conceptsFor,
  describeFact,
  isDontKnow,
  type Meaning,
  understandAnswer,
  understandQuestion,
} from "./understand";
import { type Concept, EYE_COLORS, HAIR_COLORS } from "./vocabulary";

export interface ScriptedRivalOptions {
  /** Numbers in [0, 1), like Math.random. */
  readonly random?: () => number;
  /** Waits before each reply. Must reject or resolve early when the signal aborts. */
  readonly wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}

const MIN_THINKING_MS = 700;
const EXTRA_THINKING_MS = 1_100;

/** How often it takes one of the best questions instead of any useful one. */
const FOCUS = 0.3;
const GOOD_QUESTIONS = 4;

/**
 * A rival without a service, for release 1. It keeps no state: everything comes
 * from the view, so a reloaded or retried game continues the same way. It can also
 * go on with the game of another rival, whose texts are free.
 */
export function createScriptedRival({
  random = Math.random,
  wait = waitFor,
}: ScriptedRivalOptions = {}): Rival {
  const think = (signal: AbortSignal) =>
    wait(MIN_THINKING_MS + random() * EXTRA_THINKING_MS, signal);
  return {
    async answer(context) {
      await think(context.signal);
      return answerQuestion(context);
    },
    async playTurn(context) {
      await think(context.signal);
      return context.view.phase === "asking"
        ? chooseMove(context, random)
        : reviewAnswer(context);
    },
    findMismatches: (context) => Promise.resolve(findMismatches(context)),
  };
}

function waitFor(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish);
    if (signal.aborted) finish();
  });
}

const questionsOf = (view: GameView): QuestionEntry[] =>
  view.history.filter((entry) => entry.type === "question");

// ---- Job 1: answering ----

function answerQuestion({ view, characters, language }: RivalContext): RivalReply {
  const question = questionsOf(view).at(-1);
  const own = characters.find(({ id }) => id === view.own.secret);
  if (!question || !own) throw new Error("There is no question to answer");
  const concepts = conceptsFor(characters);
  const { meaning, language: spoken } = understandQuestion(question.text, language, concepts);
  const phrases = PHRASES[spoken];
  const request = question.requests.at(-1);
  const last = request === undefined ? meaning : understandQuestion(request, language, concepts).meaning;
  // Only the last message. A question with an answer was valid, also if another rival gave it.
  if (last.type === "invalid") return { type: "invalidMessage" };
  if (meaning.type === "unclear" && view.clarificationsLeft > 0) {
    return { type: "askToClarify", text: phrases.unclear };
  }

  const names = namesFor(characters)[own.id] ?? [];
  const isSafe = (text: string) => !mentions(text, names);
  const answers = answersFor(own, meaning, spoken, concepts).filter(isSafe);
  if (question.answers.length === 0) {
    const [first] = answers;
    return first === undefined
      ? { type: "dontKnow", text: phrases.cantAnswer }
      : { type: "answer", text: first };
  }
  const detail = answers.find((text) => !isAlreadySaid(text, question.answers));
  return { type: "answer", text: detail ?? phrases.noMoreDetail };
}

/** "Yes, my character has black hair." already says "My character has black hair." */
const isAlreadySaid = (text: string, answers: readonly string[]): boolean =>
  answers.some((answer) => answer.toLowerCase().endsWith(text.toLowerCase()));

/** The direct answer, then one more detail for each request. Empty when the data doesn't say. */
function answersFor(
  own: Character,
  meaning: Meaning,
  language: Language,
  concepts: readonly Concept[],
): string[] {
  const phrases = PHRASES[language];
  const describe = (attribute: Attribute) => describeAttribute(own, attribute, language, concepts);
  if (meaning.type === "open") {
    const first = describe(meaning.attribute);
    if (first === null) return [];
    return [first, ...related(own, [meaning.attribute], language, concepts)];
  }
  if (meaning.type !== "claims") return [];

  const claims = meaning.groups.flat();
  const truth = groupsTruth(own, meaning.groups);
  if (truth === null) return [];
  const known = claims.flatMap((claim) => {
    const isTrue = conceptTruth(own, claim.concept);
    return isTrue === null ? [] : [{ concept: claim.concept, isTrue }];
  });
  const [only] = claims;
  let first: string;
  if (claims.length === 1 && only) {
    first = shortAnswer(only.concept, truth !== only.negated, only.negated, language);
  } else if (meaning.groups.length > 1) first = truth ? phrases.allTrue : phrases.notAllTrue;
  else if (!truth) first = phrases.neither;
  else {
    const fitting = claims.filter((claim) => claimTruth(own, claim) === true);
    first = statement(
      fitting.map(({ concept, negated }) => ({ concept, isTrue: !negated })),
      language,
    );
  }
  const attributes = [...new Set(claims.flatMap(({ concept }) => concept.any.map(([on]) => on)))];
  const details = attributes.flatMap((attribute) => describe(attribute) ?? []);
  const eachClaim = claims.length > 1 && known.length > 0 ? [statement(known, language)] : [];
  return [first, ...eachClaim, ...details, ...related(own, attributes, language, concepts)];
}

function describeAttribute(
  own: Character,
  attribute: Attribute,
  language: Language,
  concepts: readonly Concept[],
  only?: RegExp,
): string | null {
  const values = valuesOf(own.attributes, attribute);
  if (values === null) return null;
  if (attribute === "hairColor" && values[0] === "none") {
    return describeAttribute(own, "hairPresent", language, concepts);
  }
  if (attribute === "facialHair" && values[0] === "no") {
    const beard = describeFact("facialHair", "yes", concepts);
    return beard ? statement([{ concept: beard, isTrue: false }], language) : null;
  }
  const facts = values
    .filter((value) => !only || only.test(value))
    .flatMap((value) => describeFact(attribute, value, concepts) ?? [])
    .map((concept) => ({ concept, isTrue: true }));
  if (facts.length > 0) return statement(facts, language);
  return values.length === 0 && !only ? PHRASES[language].none : null;
}

/** What else a person would mention when asked to explain an answer better. */
const RELATED: Partial<Record<Attribute, readonly (readonly [Attribute, RegExp?])[]>> = {
  hairPresent: [["hairColor"], ["traits", /hair|ponytail|topknot|braid/]],
  hairColor: [["traits", /hair|ponytail|topknot|braid/]],
  facialHair: [["traits", /beard|sideburns/]],
  home: [["groups"]],
  groups: [["home"]],
  abilities: [["roles"]],
};

const related = (
  own: Character,
  attributes: readonly Attribute[],
  language: Language,
  concepts: readonly Concept[],
): string[] =>
  attributes
    .flatMap((attribute) => RELATED[attribute] ?? [])
    .flatMap(([attribute, only]) => describeAttribute(own, attribute, language, concepts, only) ?? []);

// ---- Job 2: playing its turn ----

interface Clue {
  readonly entry: QuestionEntry;
  readonly concept: Concept;
  readonly isTrue: boolean;
}

/** All that a question talks about. */
function conceptsIn(text: string, language: Language, concepts: readonly Concept[]): Concept[] {
  const { meaning } = understandQuestion(text, language, concepts);
  return meaning.type === "claims" ? meaning.groups.flat().map(({ concept }) => concept) : [];
}

/**
 * Its own questions read back, so nothing has to be stored besides the chat. Null if the text isn't
 * one that it writes: in "Is your character a friend of the Avatar?", a yes doesn't mean the Avatar.
 */
function conceptAsked(
  text: string,
  language: Language,
  concepts: readonly Concept[],
): Concept | null {
  const isAbout = (concept: Concept) =>
    LANGUAGES.some((spoken) => toWords(questionAbout(concept.say, spoken)) === toWords(text));
  return conceptsIn(text, language, concepts).find(isAbout) ?? null;
}

/** Every yes or no it got. The last clear answer to a question counts. */
function cluesFrom({ view, language }: RivalContext, concepts: readonly Concept[]): Clue[] {
  return questionsOf(view).flatMap((entry) => {
    if (entry.side !== view.side) return [];
    const concept = conceptAsked(entry.text, language, concepts);
    if (!concept) return [];
    const verdict = entry.answers
      .map((answer) => understandAnswer(answer, concept, language, concepts))
      .filter((read) => read === "yes" || read === "no" || read === "partly")
      .at(-1);
    // "Partly" and unclear answers rule nobody out.
    return verdict === "yes" || verdict === "no"
      ? [{ entry, concept, isTrue: verdict === "yes" }]
      : [];
  });
}

const contradicts = (character: Character, { concept, isTrue }: Clue): boolean =>
  conceptTruth(character, concept) === !isTrue;

/** The characters that fit every answer or, if none does, the ones that fit best. */
function candidatesFor(context: RivalContext, concepts: readonly Concept[]): Character[] {
  const { view, characters } = context;
  const clues = cluesFrom(context, concepts);
  const wrongGuesses = view.history.flatMap((entry) =>
    entry.type === "guess" && entry.side === view.side ? [entry.character] : [],
  );
  const possible = characters.filter(({ id }) => !wrongGuesses.includes(id));
  const isDown = ({ id }: Character) => view.own.cards.some(({ character, down }) => character === id && down);
  // Another rival lowered the cards that are down without a clue against them, for an answer that this
  // one can't read. They come back only before the ones that have a clue against them.
  const misses = (character: Character) =>
    clues.filter((clue) => contradicts(character, clue)).length || (isDown(character) ? 0.5 : 0);
  const fewest = Math.min(...possible.map(misses));
  return possible.filter((character) => misses(character) === fewest);
}

function chooseMove(context: RivalContext, random: () => number): RivalMove {
  const { view, characters, language } = context;
  const concepts = conceptsFor(characters);
  const candidates = candidatesFor(context, concepts);
  const pick = <T>(items: readonly T[]): T => {
    const item = items[Math.floor(random() * items.length)];
    if (item === undefined) throw new Error("There is nothing to choose from");
    return item;
  };
  if (candidates.length === 1) return { type: "guess", character: pick(candidates).id };

  const asked = questionsOf(view)
    .filter(({ side }) => side === view.side)
    .flatMap(({ text }) => conceptsIn(text, language, concepts));
  const allNames = Object.values(namesFor(characters)).flat();
  const useful = [...HAIR_COLORS.values(), ...EYE_COLORS.values(), ...concepts]
    .filter((concept) => concept.ask && !asked.includes(concept))
    .map((concept) => {
      const truths = candidates.map((character) => conceptTruth(character, concept));
      const yes = truths.filter((truth) => truth === true).length;
      const no = truths.filter((truth) => truth === false).length;
      return { text: questionAbout(concept.say, language), split: Math.min(yes, no) };
    })
    // A question that names a character would count as a guess.
    .filter(({ text, split }) => split > 0 && !mentions(text, allNames))
    .sort((a, b) => b.split - a.split);
  if (useful.length === 0) return { type: "guess", character: pick(candidates).id };
  // One beatable level: often a sensible question, sometimes just any useful one.
  const options = random() < FOCUS ? useful.slice(0, GOOD_QUESTIONS) : useful;
  return { type: "ask", text: pick(options).text };
}

function reviewAnswer(context: RivalContext): RivalMove {
  const { view, characters, language } = context;
  const concepts = conceptsFor(characters);
  const question = questionsOf(view).at(-1);
  if (question?.side !== view.side) throw new Error("There is no answer to review");
  const concept = conceptAsked(question.text, language, concepts);
  const answer = question.answers.at(-1) ?? "";
  // Another rival asked the others, so a clearer answer wouldn't help.
  const verdict = concept
    ? understandAnswer(answer, concept, language, concepts)
    : isDontKnow(answer)
      ? "dontKnow"
      : "partly";
  if (verdict === "dontKnow") return { type: "notAnAnswer", as: "dontKnow" };
  if (verdict === "invalid") return { type: "notAnAnswer", as: "invalidMessage" };
  if (verdict === "unclear" && view.phase === "reviewing" && view.requestsLeft > 0) {
    const [first, second] = PHRASES[language].yesOrNo;
    return { type: "requestBetter", text: question.requests.length === 0 ? first : second };
  }
  const keep = new Set(candidatesFor(context, concepts).map(({ id }) => id));
  const move = (from: boolean, to: boolean) =>
    view.own.cards
      .filter(({ character, down }) => down === from && !keep.has(character) === to)
      .map(({ character }) => character);
  const [last] = keep;
  return {
    type: "cards",
    lower: move(false, true),
    raise: move(true, false),
    guess: keep.size === 1 && last !== undefined ? last : null,
  };
}

// ---- After the end ----

/** Ids of its questions whose answer didn't match the player's character. */
function findMismatches(context: RivalContext): number[] {
  const { view, characters } = context;
  // The view has no secret of the other side until the game has ended.
  const theirs = characters.find(({ id }) => id === view.other.secret);
  if (view.phase !== "ended" || !theirs) return [];
  return cluesFrom(context, conceptsFor(characters))
    .filter((clue) => contradicts(theirs, clue))
    .map(({ entry }) => entry.id);
}
